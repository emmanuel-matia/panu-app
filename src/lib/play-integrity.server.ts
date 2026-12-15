import { PANU_ANDROID_PACKAGE } from './play-billing-rules';
import { PlayAccessError, playAccessToken, playKeyState } from './play-billing.server';
import { integrityAccessFromProbe, type IntegrityAccessState } from './play-integrity-rules';

/**
 * Déchiffrement des jetons Play Integrity par Google, côté serveur uniquement, avec le compte de service déjà
 * enregistré pour Google Play. Le navigateur ne fournit que le jeton opaque : aucun verdict venant de lui n'est accepté.
 */
const ENDPOINT = `https://playintegrity.googleapis.com/v1/${PANU_ANDROID_PACKAGE}:decodeIntegrityToken`;
const SCOPE = 'https://www.googleapis.com/auth/playintegrity';

async function decodeRequest(token: string, accessToken: string) {
  return fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ integrity_token: token }),
    signal: AbortSignal.timeout(15_000),
  });
}

export type DecodeResult = { status: 'decoded'; payload: unknown } | { status: 'invalid_token' } | { status: 'unavailable'; reason: string };

/** `unavailable` (clé, réseau, quota, panne Google) n'est jamais un indice contre le membre. */
export async function decodeIntegrityToken(token: string): Promise<DecodeResult> {
  let accessToken: string;
  try { accessToken = await playAccessToken(SCOPE); } catch (e) { return { status: 'unavailable', reason: e instanceof PlayAccessError ? e.state : 'unreachable' }; }
  let response: Response;
  try { response = await decodeRequest(token, accessToken); } catch { return { status: 'unavailable', reason: 'unreachable' }; }
  if (response.status === 400) return { status: 'invalid_token' };
  if (!response.ok) { console.error(`Play Integrity refusé [${response.status}]`); return { status: 'unavailable', reason: `http_${response.status}` }; }
  try {
    const body = (await response.json()) as { tokenPayloadExternal?: unknown };
    return body.tokenPayloadExternal && typeof body.tokenPayloadExternal === 'object' ? { status: 'decoded', payload: body.tokenPayloadExternal } : { status: 'unavailable', reason: 'empty' };
  } catch { return { status: 'unavailable', reason: 'unreadable' }; }
}

/** Contrôle réel pour le fondateur : Google doit refuser un jeton volontairement invalide pour « argument invalide ». */
export async function checkPlayIntegrityAccess(): Promise<IntegrityAccessState> {
  const state = playKeyState();
  if (state !== 'ok') return state;
  let accessToken: string;
  try { accessToken = await playAccessToken(SCOPE); } catch (e) {
    const s = e instanceof PlayAccessError ? e.state : 'unreachable';
    return s === 'key_rejected' || s === 'invalid' || s === 'missing' ? s : 'unreachable';
  }
  try {
    const response = await decodeRequest('controle-de-liaison-panu', accessToken);
    return integrityAccessFromProbe(response.status, (await response.text()).slice(0, 2000));
  } catch { return 'unreachable'; }
}
