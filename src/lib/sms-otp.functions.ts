import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { isSmsCountryOpen, SMS_CODE_LENGTH } from "./phone-signin-rules";
import { attachPhone, checkCode, openSession, smsOpen, startCode, userIdByPhone } from "./sms-otp.server";

const phone = z.string().regex(/^\+[1-9]\d{7,14}$/);
const code = z.string().regex(new RegExp(`^\\d{${SMS_CODE_LENGTH}}$`));

/** La connexion par SMS est-elle ouverte à tous ? (bouton affiché seulement dans ce cas) */
export const smsSignInStatus = createServerFn({ method: "GET" }).handler(async () => ({ open: await smsOpen() }));

export const smsLinkStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Avant l'ouverture, seul le fondateur peut vérifier son propre numéro : c'est cet essai réel qui ouvre le service.
    if (await smsOpen()) return { allowed: true };
    const { data } = await context.supabase.rpc("is_founder", { _uid: context.userId });
    return { allowed: data === true };
  });

export const requestSignInCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ phone }).parse(input))
  .handler(async ({ data }) => {
    if (!(await smsOpen())) return { ok: false as const, reason: "closed" as const };
    if (!isSmsCountryOpen(data.phone)) return { ok: false as const, reason: "country" as const };
    return startCode(data.phone, "signin", null);
  });

export const verifySignInCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ phone, code }).parse(input))
  .handler(async ({ data }) => {
    const checked = await checkCode(data.phone, "signin", null, data.code);
    if (!checked.ok) return checked;
    const session = await openSession(data.phone);
    if (!session) return { ok: false as const, reason: "session" as const };
    return { ok: true as const, session };
  });

export const requestLinkCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await smsOpen())) {
      const { data: founder } = await context.supabase.rpc("is_founder", { _uid: context.userId });
      if (founder !== true) return { ok: false as const, reason: "closed" as const };
    }
    if (!isSmsCountryOpen(data.phone)) return { ok: false as const, reason: "country" as const };
    const owner = await userIdByPhone(data.phone);
    if (owner && owner !== context.userId) return { ok: false as const, reason: "taken" as const };
    return startCode(data.phone, "link", context.userId);
  });

export const verifyLinkCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone, code }).parse(input))
  .handler(async ({ data, context }) => {
    const checked = await checkCode(data.phone, "link", context.userId, data.code);
    if (!checked.ok) return checked;
    return attachPhone(context.userId, data.phone);
  });
