import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

import {
  assessIntegrity, INTEGRITY_MAX_CHALLENGES_PER_HOUR, INTEGRITY_RECHECK_MS, INTEGRITY_REJECTION_LABELS, PLAY_INTEGRITY_PROJECT_NUMBER,
  type IntegrityAccessState, type IntegritySignal,
} from './play-integrity-rules';

/** Défi à usage unique pour l'application Android. Aucun défi si un contrôle récent existe déjà (quota Google). */
export const startIntegrityCheck = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ needed: false } | { needed: true; requestHash: string; cloudProjectNumber: string }> => {
    const { playServerConfigured } = await import('./play-billing.server');
    if (!playServerConfigured()) return { needed: false };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: recent } = await supabaseAdmin.from('integrity_verdicts').select('id').eq('user_id', context.userId).eq('outcome', 'verified')
      .gt('created_at', new Date(Date.now() - INTEGRITY_RECHECK_MS).toISOString()).limit(1);
    if (recent?.length) return { needed: false };
    const { count } = await supabaseAdmin.from('integrity_challenges').select('id', { count: 'exact', head: true }).eq('user_id', context.userId)
      .gt('created_at', new Date(Date.now() - 3600_000).toISOString());
    if ((count ?? 0) >= INTEGRITY_MAX_CHALLENGES_PER_HOUR) return { needed: false };
    await supabaseAdmin.from('integrity_challenges').delete().eq('user_id', context.userId).lt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString());
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const requestHash = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const { error } = await supabaseAdmin.from('integrity_challenges').insert({ user_id: context.userId, nonce: requestHash });
    if (error) throw new Error('Contrôle indisponible');
    return { needed: true, requestHash, cloudProjectNumber: PLAY_INTEGRITY_PROJECT_NUMBER };
  });

/**
 * Reçoit le jeton opaque du téléphone, le fait déchiffrer par Google et enregistre le verdict.
 * La réponse au téléphone ne contient aucun détail : un verdict ne bloque rien et n'est lu que par le fondateur.
 */
export const submitIntegrityToken = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ requestHash: z.string().min(20).max(100), token: z.string().min(20).max(20_000) }).parse(input))
  .handler(async ({ context, data }): Promise<{ recorded: boolean }> => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: used, error } = await supabaseAdmin.rpc('integrity_use_challenge', { _user: context.userId, _nonce: data.requestHash });
    if (error || used !== true) return { recorded: false };
    const { decodeIntegrityToken } = await import('./play-integrity.server');
    const decoded = await decodeIntegrityToken(data.token);
    const save = async (row: { outcome: string; level?: string; signals?: IntegritySignal[]; version_code?: string | null; sdk_version?: number | null; detail?: string }) => {
      const { error: saveError } = await supabaseAdmin.from('integrity_verdicts').insert({ user_id: context.userId, ...row });
      if (saveError) console.error('Verdict d’intégrité non enregistré');
      return { recorded: !saveError };
    };
    if (decoded.status === 'unavailable') return save({ outcome: 'unavailable', detail: `Google indisponible (${decoded.reason}).` });
    if (decoded.status === 'invalid_token') return save({ outcome: 'rejected', detail: 'Jeton illisible pour Google.' });
    let result: ReturnType<typeof assessIntegrity>;
    try { result = assessIntegrity(decoded.payload, { requestHash: data.requestHash, now: Date.now() }); }
    catch { return save({ outcome: 'unavailable', detail: 'Réponse de Google illisible.' }); }
    if (result.outcome === 'rejected') return save({ outcome: 'rejected', detail: INTEGRITY_REJECTION_LABELS[result.reason] });
    return save({ outcome: 'verified', level: result.level, signals: result.signals, version_code: result.versionCode, sdk_version: result.sdkVersion });
  });

export type IntegrityOverview = {
  access: IntegrityAccessState;
  checks_30d: number;
  accounts_30d: number;
  last_at: string | null;
  levels: Record<string, number>;
  categories: { category: string; state: string; n: number }[];
  alerts: { id: string; username: string | null; name: string | null; outcome: string; level: string | null; signals: IntegritySignal[]; version_code: string | null; sdk_version: number | null; detail: string | null; at: string }[];
};

/** Synthèse pour le fondateur (la base refuse tout autre compte) et contrôle réel de la liaison avec Google. */
export const getIntegrityOverview = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<IntegrityOverview> => {
    const { data, error } = await context.supabase.rpc('integrity_admin_overview');
    if (error) throw new Error(error.message);
    const { checkPlayIntegrityAccess } = await import('./play-integrity.server');
    return { ...(data as unknown as Omit<IntegrityOverview, 'access'>), access: await checkPlayIntegrityAccess() };
  });
