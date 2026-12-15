import { z } from 'zod';
import { PANU_ANDROID_PACKAGE, parsePlayServiceAccount, playAccessFromStatus, PLAY_KEY_ENV, playOrderSchema, playPurchaseSchema, type PlayAccessState, type PlayKeyState, type PlayServiceAccount } from './play-billing-rules';

/**
 * Independent reads from Google Play, server-side only. The service account key lives in the
 * GOOGLE_PLAY_SERVICE_ACCOUNT_JSON secret (fallback name: panu_play_billing); without a readable key nothing here
 * runs and no Play purchase is offered. The key is never returned, logged or sent to a browser.
 * Never accept an access token or a Google response from the browser.
 */
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PANU_ANDROID_PACKAGE}`;
function keyResult() {
  for (const name of PLAY_KEY_ENV) { const raw = process.env[name]; if (raw?.trim()) return parsePlayServiceAccount(raw); }
  return parsePlayServiceAccount(null);
}
function serviceAccount(): PlayServiceAccount | null { const r = keyResult(); return r.state === 'ok' ? r.account : null; }
export function playKeyState(): PlayKeyState { return keyResult().state; }
export function playServerConfigured(): boolean { return serviceAccount() !== null; }
export class PlayAccessError extends Error { constructor(readonly state: PlayAccessState, message: string) { super(message); } }

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text = (value: string) => new TextEncoder().encode(value);

export async function playAccessToken(scope = 'https://www.googleapis.com/auth/androidpublisher'): Promise<string> {
  const account = serviceAccount();
  if (!account) throw new PlayAccessError(playKeyState() === 'invalid' ? 'invalid' : 'missing', 'Accès Google Play non configuré');
  const pem = account.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  let key: CryptoKey;
  try { key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']); }
  catch { throw new PlayAccessError('invalid', 'Clé Google Play illisible'); }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(text(JSON.stringify({ alg: 'RS256', typ: 'JWT' })))}.${b64url(text(JSON.stringify({ iss: account.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600 })))}`;
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, text(unsigned)));
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => { throw new PlayAccessError('unreachable', 'Google Play injoignable'); });
  if (!response.ok) { console.error(`Google OAuth refusé [${response.status}]`); throw new PlayAccessError(response.status >= 500 ? 'unreachable' : 'key_rejected', 'Google Play a refusé l’accès du serveur PANU'); }
  return z.object({ access_token: z.string().min(1) }).parse(await response.json()).access_token;
}

async function playGet(path: string, accessToken: string): Promise<unknown> {
  const response = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) { console.error(`Google Play lecture refusée [${response.status}]`); throw new Error('Google Play n’a pas confirmé cet achat'); }
  return response.json();
}
export async function readGooglePlayPurchase(purchaseToken: string, accessToken: string) {
  if (!purchaseToken || purchaseToken.length > 4096 || !accessToken) throw new Error('Accès Google Play non configuré');
  return playPurchaseSchema.parse(await playGet(`/purchases/productsv2/tokens/${encodeURIComponent(purchaseToken)}`, accessToken));
}
export async function readGooglePlayOrder(googleOrderId: string, accessToken: string) {
  return playOrderSchema.parse(await playGet(`/orders/${encodeURIComponent(googleOrderId)}`, accessToken));
}
/** Consumed only after the wallet credit is durable, so an uncredited purchase is refunded by Google. */
export async function consumeGooglePlayPurchase(productId: string, purchaseToken: string, accessToken: string): Promise<boolean> {
  const response = await fetch(`${API}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:consume`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) console.error(`Google Play consommation refusée [${response.status}]`);
  return response.ok;
}

/** Refunds, revocations and chargebacks Google recorded over the last 30 days (the longest window Google keeps). */
export async function listGooglePlayRefunds(accessToken: string) {
  const { playRefundEntries } = await import('./play-billing-rules');
  const since = Date.now() - 29 * 24 * 3600 * 1000;
  const all: ReturnType<typeof playRefundEntries>['refunds'] = [];
  let token: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const query = new URLSearchParams({ startTime: String(since), type: '0', maxResults: '1000', ...(token ? { token } : {}) });
    const parsed = playRefundEntries(await playGet(`/purchases/voidedpurchases?${query.toString()}`, accessToken));
    all.push(...parsed.refunds);
    token = parsed.next;
    if (!token) break;
  }
  return all;
}

/** Live check for the founder: key readable, accepted by Google, and allowed to read PANU's Play orders. Returns a state only. */
export async function checkGooglePlayAccess(): Promise<PlayAccessState> {
  const state = playKeyState();
  if (state !== 'ok') return state;
  let accessToken: string;
  try { accessToken = await playAccessToken(); } catch (e) { return e instanceof PlayAccessError ? e.state : 'unreachable'; }
  try {
    const response = await fetch(`${API}/purchases/voidedpurchases?maxResults=1`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) console.error(`Contrôle Google Play refusé [${response.status}]`);
    return playAccessFromStatus(response.status, response.ok ? '' : (await response.text()).slice(0, 2000));
  } catch { return 'unreachable'; }
}
