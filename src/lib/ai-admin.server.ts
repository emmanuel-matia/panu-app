/** Tests de connexion réels des fournisseurs IA (serveur uniquement). Aucune clé n'est renvoyée, seulement le résultat. */
import { FAL_KEY_NAMES, optionalKey } from "./ai-providers.server";
import { AI_PROVIDER_KEYS, type AiProviderId } from "./ai-routing-rules";

export type AiCheck = {
  ok: boolean;
  summary: string;
  /** Modèles accessibles regroupés par usage, et solde quand le fournisseur le communique. */
  details: { models?: Record<string, string[]>; balance?: string };
};

const UA = { "User-Agent": "PANU-AI-Check/1.0" };

async function get(url: string, headers: Record<string, string>): Promise<{ status: number; json: unknown }> {
  const response = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(20_000) });
  const json: unknown = await response.json().catch(() => null);
  return { status: response.status, json };
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<{ status: number; json: unknown }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { ...UA, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const json: unknown = await response.json().catch(() => null);
  return { status: response.status, json };
}

function errorText(json: unknown): string {
  const body = json as { error?: { message?: string } | string; detail?: { message?: string } | string; message?: string } | null;
  const raw =
    (typeof body?.error === "string" ? body.error : body?.error?.message) ??
    (typeof body?.detail === "string" ? body.detail : body?.detail?.message) ??
    body?.message ??
    "";
  return raw.split("\n")[0]?.slice(0, 180) ?? "";
}

function group(names: string[], rules: [string, RegExp][]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const name of names) {
    const label = rules.find(([, re]) => re.test(name))?.[0];
    if (!label) continue;
    (out[label] ??= []).push(name);
  }
  return out;
}

const PROBE = "Réponds seulement : OK";

async function checkGemini(key: string): Promise<AiCheck> {
  const list = await get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { "x-goog-api-key": key });
  if (list.status !== 200) return { ok: false, summary: `Clé refusée ou service injoignable (${list.status}). ${errorText(list.json)}`, details: {} };
  const names = ((list.json as { models?: { name?: string }[] }).models ?? []).map((m) => (m.name ?? "").replace("models/", ""));
  const models = group(names, [
    ["Voix", /tts/],
    ["Musique", /lyria/],
    ["Vidéo", /omni|veo/],
    ["Images", /image|banana/],
    ["Conversation en direct", /live|native-audio/],
    ["Transcription", /transcribe/],
    ["Texte et analyse", /^gemini-.*(flash|pro)|^gemini-4/],
  ]);
  const probe = await post(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
    { "x-goog-api-key": key },
    { contents: [{ role: "user", parts: [{ text: PROBE }] }] },
  );
  return probe.status === 200
    ? { ok: true, summary: `Clé valide, texte testé avec succès. ${names.length} modèles listés ; image, musique et vidéo exigent la facturation activée sur le compte Google (le dernier appel réel de chaque usage indique leur état).`, details: { models } }
    : { ok: false, summary: `Clé valide mais le texte échoue (${probe.status}). ${errorText(probe.json)}`, details: { models } };
}

async function checkOpenai(key: string): Promise<AiCheck> {
  const auth = { Authorization: `Bearer ${key}` };
  const list = await get("https://api.openai.com/v1/models", auth);
  if (list.status !== 200) return { ok: false, summary: `Clé refusée ou service injoignable (${list.status}). ${errorText(list.json)}`, details: {} };
  const names = ((list.json as { data?: { id?: string }[] }).data ?? []).map((m) => m.id ?? "").sort();
  const models = group(names, [
    ["Voix", /tts/],
    ["Transcription", /transcribe|whisper/],
    ["Images", /image|dall-e/],
    ["Vidéo", /sora/],
    ["Modération", /moderation/],
    ["Texte et analyse", /^(gpt|o\d|chat)/],
  ]);
  const probe = await post("https://api.openai.com/v1/chat/completions", auth, {
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: PROBE }],
    max_tokens: 3,
  });
  return probe.status === 200
    ? { ok: true, summary: `Clé valide, texte testé avec succès. ${names.length} modèles listés.`, details: { models } }
    : { ok: false, summary: `Clé valide mais les demandes sont refusées (${probe.status}). ${errorText(probe.json)}`, details: { models } };
}

async function checkOpenrouter(key: string): Promise<AiCheck> {
  const info = await get("https://openrouter.ai/api/v1/key", { Authorization: `Bearer ${key}` });
  if (info.status !== 200) return { ok: false, summary: `Clé refusée (${info.status}). ${errorText(info.json)}`, details: {} };
  const d = (info.json as { data?: { limit?: number | null; limit_remaining?: number | null; usage?: number } }).data ?? {};
  const credits = await get("https://openrouter.ai/api/v1/credits", { Authorization: `Bearer ${key}` });
  const c = (credits.json as { data?: { total_credits?: number; total_usage?: number } } | null)?.data;
  const remaining = c ? Math.max(0, (c.total_credits ?? 0) - (c.total_usage ?? 0)) : null;
  const limit = d.limit == null ? "Aucun plafond défini sur la clé" : `Plafond de la clé ${d.limit} USD`;
  const balance = remaining === null ? limit : `Crédit restant ${remaining.toFixed(2)} USD · ${limit}`;
  const video =
    remaining === null
      ? " Le crédit du compte n'a pas pu être lu : la vidéo en dépend."
      : remaining > 0
        ? " Crédit disponible : la vidéo peut être créée."
        : " Vidéo impossible : le compte n'a aucun crédit acheté (la vidéo est payante chez OpenRouter).";
  const probe = await post("https://openrouter.ai/api/v1/chat/completions", { Authorization: `Bearer ${key}` }, {
    model: "openrouter/free",
    messages: [{ role: "user", content: PROBE }],
    max_tokens: 20,
  });
  return probe.status === 200
    ? { ok: true, summary: `Clé valide, texte (modèles gratuits) testé avec succès.${video}`, details: { balance, models: { Vidéo: ["google/gemini-omni-1.2-flash"] } } }
    : { ok: false, summary: `Clé valide mais le texte échoue (${probe.status}). ${errorText(probe.json)}`, details: { balance } };
}

async function checkCloudflare(token: string): Promise<AiCheck> {
  const auth = { Authorization: `Bearer ${token}` };
  const accounts = await get("https://api.cloudflare.com/client/v4/accounts", auth);
  const account = (accounts.json as { result?: { id?: string }[] } | null)?.result?.[0]?.id;
  if (accounts.status !== 200 || !account) return { ok: false, summary: `Jeton refusé ou aucun compte accessible (${accounts.status}).`, details: {} };
  const probe = await post(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`, auth, {
    messages: [{ role: "user", content: PROBE }],
    max_tokens: 10,
  });
  return probe.status === 200
    ? { ok: true, summary: "Jeton valide, texte testé avec succès.", details: {} }
    : { ok: false, summary: `Jeton valide mais le texte échoue (${probe.status}).`, details: {} };
}

async function checkStability(key: string): Promise<AiCheck> {
  const r = await get("https://api.stability.ai/v1/user/balance", { Authorization: `Bearer ${key}` });
  if (r.status !== 200) return { ok: false, summary: `Clé refusée (${r.status}). ${errorText(r.json)}`, details: {} };
  const credits = Number((r.json as { credits?: number }).credits ?? 0);
  const balance = `${credits.toFixed(2)} crédits Stability`;
  return credits > 0
    ? { ok: true, summary: "Clé valide, solde disponible.", details: { balance } }
    : { ok: false, summary: "Clé valide mais solde à zéro : aucune image ne peut être créée.", details: { balance } };
}

async function checkElevenlabs(key: string): Promise<AiCheck> {
  const sub = await get("https://api.elevenlabs.io/v1/user/subscription", { "xi-api-key": key });
  if (sub.status === 200) {
    const s = sub.json as { tier?: string; character_count?: number; character_limit?: number; status?: string };
    const balance = `Offre ${s.tier ?? "?"} : ${s.character_count ?? 0} / ${s.character_limit ?? 0} caractères utilisés`;
    return s.status && s.status !== "active" && s.status !== "trialing"
      ? { ok: false, summary: `Clé valide mais abonnement ${s.status}.`, details: { balance } }
      : { ok: true, summary: "Clé valide.", details: { balance } };
  }
  const models = await get("https://api.elevenlabs.io/v1/models", { "xi-api-key": key });
  const limited = (models.json as { detail?: { status?: string } } | null)?.detail?.status === "missing_permissions";
  return models.status === 200 || limited
    ? { ok: true, summary: "Clé acceptée ; ses droits ne permettent pas de lire le solde. Le dernier appel réel ci-dessus indique si la voix et la musique fonctionnent.", details: {} }
    : { ok: false, summary: `Clé refusée (${models.status}). ${errorText(models.json)}`, details: {} };
}

async function checkFal(key: string): Promise<AiCheck> {
  const r = await get("https://queue.fal.run/fal-ai/flux/requests/00000000-0000-0000-0000-000000000000/status", { Authorization: `Key ${key}` });
  return r.status === 401 || r.status === 403
    ? { ok: false, summary: `Clé refusée (${r.status}). ${errorText(r.json)}`, details: {} }
    : { ok: true, summary: "Clé acceptée ; Fal.ai ne communique pas le solde sans lancer une création payante. Le dernier appel réel indique son état.", details: {} };
}

async function checkPixverse(key: string): Promise<AiCheck> {
  const r = await get("https://app-api.pixverse.ai/openapi/v2/account/balance", { "API-KEY": key, "Ai-trace-id": crypto.randomUUID() });
  const body = r.json as { ErrCode?: number; ErrMsg?: string; Resp?: { credit_monthly?: number; credit_package?: number } } | null;
  if (r.status !== 200 || body?.ErrCode !== 0) return { ok: false, summary: `Clé refusée (${r.status}). ${body?.ErrMsg ?? ""}`.trim(), details: {} };
  const credits = (body.Resp?.credit_monthly ?? 0) + (body.Resp?.credit_package ?? 0);
  const balance = `${credits} crédits PixVerse`;
  return credits > 0
    ? { ok: true, summary: "Clé valide, solde disponible.", details: { balance } }
    : { ok: false, summary: "Clé valide mais solde à zéro : aucune vidéo ne peut être créée.", details: { balance } };
}

async function checkMagichour(key: string): Promise<AiCheck> {
  const r = await get("https://api.magichour.ai/v1/account", { Authorization: `Bearer ${key}` });
  if (r.status !== 200) return { ok: false, summary: `Clé refusée (${r.status}). ${errorText(r.json)}`.trim(), details: {} };
  const account = r.json as { tier?: string; credits?: number } | null;
  const credits = typeof account?.credits === "number" ? account.credits : 0;
  const balance = `${credits} crédits Magic Hour (offre ${account?.tier ?? "?"})`;
  return credits > 0
    ? { ok: true, summary: "Clé valide, crédits disponibles.", details: { balance } }
    : { ok: false, summary: "Clé valide mais crédits à zéro : aucune vidéo ne peut être créée.", details: { balance } };
}

const CHECKS: Record<AiProviderId, (key: string) => Promise<AiCheck>> = {
  gemini: checkGemini,
  openai: checkOpenai,
  openrouter: checkOpenrouter,
  cloudflare: checkCloudflare,
  stability: checkStability,
  elevenlabs: checkElevenlabs,
  fal: checkFal,
  pixverse: checkPixverse,
  magichour: checkMagichour,
};

export function providerKeyPresent(provider: AiProviderId): boolean {
  return optionalKey(...(provider === "fal" ? FAL_KEY_NAMES : AI_PROVIDER_KEYS[provider])) !== null;
}

/** Teste un fournisseur avec sa clé serveur ; une panne du test ne bloque pas les autres. */
export async function checkProvider(provider: AiProviderId): Promise<AiCheck> {
  const key = optionalKey(...(provider === "fal" ? FAL_KEY_NAMES : AI_PROVIDER_KEYS[provider]));
  if (!key) return { ok: false, summary: "Aucune clé enregistrée pour ce fournisseur.", details: {} };
  try {
    return await CHECKS[provider](key);
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ok: false, summary: timeout ? "Le fournisseur n'a pas répondu à temps." : "Test impossible : fournisseur injoignable.", details: {} };
  }
}
