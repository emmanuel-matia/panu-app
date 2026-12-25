import { getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";

import { mintSessionToken } from "./passkeys.server";
import { SMS_CODE_LENGTH, SMS_CODE_TTL_SECONDS, SMS_DAILY_CAP, smsText, type SmsReason } from "./phone-signin-rules";

/**
 * Codes SMS de PANU : générés et vérifiés ici, envoyés par Coussema (clé `COUSSEMA_API_KEY`, serveur uniquement).
 * La base ne garde qu'une empreinte du code ; les limites (délai, quotas, essais, expiration) sont dans `sms_otp_*`.
 */
export type SmsPurpose = "signin" | "link";
export type SmsFailure = { ok: false; reason: SmsReason; seconds?: number };
export type SmsSession = { tokenHash: string } | { access_token: string; refresh_token: string };

const COUSSEMA_URL = "https://api.coussema.com/v1/sms/send";
const outcome = z.object({ ok: z.boolean(), reason: z.string().optional(), seconds: z.number().optional() });

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function hmac(message: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("Configuration serveur incomplète");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const codeHash = (phone: string, purpose: SmsPurpose, code: string) => hmac(`sms-otp:${purpose}:${phone}:${code}`);

function randomCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  return String(n % 10 ** SMS_CODE_LENGTH).padStart(SMS_CODE_LENGTH, "0");
}

/** Ouverte à tous seulement après qu'un vrai code reçu par SMS a été validé une première fois. */
export async function smsOpen(): Promise<boolean> {
  const db = await admin();
  const { data, error } = await db.rpc("sms_signin_open");
  if (error) { console.error("sms open", error.message); return false; }
  return data === true;
}

export async function userIdByPhone(phone: string): Promise<string | null> {
  const db = await admin();
  const { data, error } = await db.rpc("sms_auth_user_by_phone", { _phone: phone });
  if (error) throw new Error("Recherche du compte impossible");
  return data ?? null;
}

async function sendSms(id: string, phone: string, code: string): Promise<boolean> {
  const apiKey = process.env["COUSSEMA_API_KEY"];
  if (!apiKey) { console.error("sms send: COUSSEMA_API_KEY absent"); return false; }
  try {
    const response = await fetch(COUSSEMA_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": id },
      // Expéditeur approuvé chez Coussema ; « Coussema » est l'expéditeur partagé tant que « PANU » n'y est pas validé.
      body: JSON.stringify({ to: phone, message: smsText(code), senderName: process.env["COUSSEMA_SENDER_NAME"] || "Coussema", clientReference: id }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return true;
    const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
    // Ni numéro ni code dans le journal : seulement le statut et le code d'erreur du fournisseur.
    console.error(`sms send refused [${response.status}] ${typeof body?.code === "string" ? body.code : ""}`);
    return false;
  } catch (error) {
    console.error("sms send failed", error instanceof Error ? error.name : "error");
    return false;
  }
}

export async function startCode(phone: string, purpose: SmsPurpose, userId: string | null): Promise<{ ok: true } | SmsFailure> {
  const db = await admin();
  const id = crypto.randomUUID();
  const code = randomCode();
  const ip = getRequestIP({ xForwardedFor: true });
  const { data, error } = await db.rpc("sms_otp_begin", {
    _id: id, _phone: phone, _purpose: purpose, _user: userId as string, _code_hash: await codeHash(phone, purpose, code),
    _ip_hash: (ip ? await hmac(`sms-ip:${ip}`) : null) as string, _ttl_seconds: SMS_CODE_TTL_SECONDS, _daily_cap: SMS_DAILY_CAP,
  });
  const begun = outcome.safeParse(data);
  if (error || !begun.success) { console.error("sms begin", error?.message ?? "réponse inattendue"); return { ok: false, reason: "unavailable" }; }
  if (!begun.data.ok) return { ok: false, reason: (begun.data.reason ?? "unavailable") as SmsReason, ...(begun.data.seconds ? { seconds: begun.data.seconds } : {}) };
  const sent = await sendSms(id, phone, code);
  await db.rpc("sms_otp_mark", { _id: id, _sent: sent });
  return sent ? { ok: true } : { ok: false, reason: "unavailable" };
}

export async function checkCode(phone: string, purpose: SmsPurpose, userId: string | null, code: string): Promise<{ ok: true } | SmsFailure> {
  const db = await admin();
  const { data, error } = await db.rpc("sms_otp_verify", { _phone: phone, _purpose: purpose, _user: userId as string, _code_hash: await codeHash(phone, purpose, code) });
  const checked = outcome.safeParse(data);
  if (error || !checked.success) { console.error("sms verify", error?.message ?? "réponse inattendue"); return { ok: false, reason: "none" }; }
  return checked.data.ok ? { ok: true } : { ok: false, reason: (checked.data.reason ?? "wrong") as SmsReason };
}

const tokens = z.object({ access_token: z.string().min(1), refresh_token: z.string().min(1) });

/**
 * Session du compte de ce numéro vérifié ; le compte est créé s'il n'existe pas, jamais un deuxième pour un numéro
 * déjà rattaché. Compte avec e-mail : même jeton à usage unique que les passkeys. Compte au numéro seul (il n'a pas
 * de mot de passe à lui) : mot de passe aléatoire jetable, connu de personne, utilisé une fois ici.
 */
export async function openSession(phone: string): Promise<SmsSession | null> {
  const db = await admin();
  let userId = await userIdByPhone(phone);
  if (!userId) {
    const { data, error } = await db.auth.admin.createUser({ phone, phone_confirm: true });
    if (error || !data.user) { console.error("sms create account", error?.message ?? ""); return null; }
    userId = data.user.id;
  }
  const { data: found } = await db.auth.admin.getUserById(userId);
  const user = found?.user;
  if (!user || (user.banned_until && new Date(user.banned_until) > new Date())) return null;
  if (user.email) {
    try { return { tokenHash: await mintSessionToken(userId) }; } catch { return null; }
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const password = `${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}aZ9!`;
  const { error } = await db.auth.admin.updateUserById(userId, { password });
  if (error) { console.error("sms session password", error.message); return null; }
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ phone, password }),
  });
  const parsed = tokens.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) { console.error(`sms session [${response.status}]`); return null; }
  return parsed.data;
}

/** Rattache le numéro vérifié au compte connecté ; refusé s'il appartient déjà à un autre compte. */
export async function attachPhone(userId: string, phone: string): Promise<{ ok: true } | SmsFailure> {
  const owner = await userIdByPhone(phone);
  if (owner && owner !== userId) return { ok: false, reason: "taken" };
  if (owner === userId) return { ok: true };
  const db = await admin();
  const { error } = await db.auth.admin.updateUserById(userId, { phone, phone_confirm: true });
  if (error) { console.error("sms attach", error.message); return { ok: false, reason: /already|exists|registered/i.test(error.message) ? "taken" : "session" }; }
  return { ok: true };
}
