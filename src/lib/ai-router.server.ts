/** Moteur central PANU : choisit les fournisseurs IA actifs dans l'ordre de priorité et essaie le suivant en cas d'échec. */
import {
  AI_PROVIDER_LABELS,
  DEFAULT_AI_ENABLED,
  fullOrder,
  isAccountFailure,
  isAiProvider,
  planProviders,
  type AiCapability,
  type AiProviderId,
} from "./ai-routing-rules";

export type RoutedAttempt<T> = { id: AiProviderId; provider?: string; run: () => Promise<T> };

type Config = {
  enabled: Partial<Record<AiProviderId, boolean>>;
  routing: Partial<Record<AiCapability, string[]>>;
  loadedAt: number;
};

const CONFIG_TTL_MS = 20_000;
const COOLING_MINUTES = 10;
let cached: Config | null = null;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Réglages du fondateur (fournisseurs actifs, priorités) ; valeurs par défaut si la base est illisible. */
export async function loadAiConfig(force = false): Promise<Config> {
  if (!force && cached && Date.now() - cached.loadedAt < CONFIG_TTL_MS) return cached;
  const config: Config = { enabled: { ...DEFAULT_AI_ENABLED }, routing: {}, loadedAt: Date.now() };
  try {
    const db = await admin();
    const [settings, routes] = await Promise.all([
      db.from("ai_provider_settings").select("provider, enabled"),
      db.from("ai_routing").select("capability, provider_order"),
    ]);
    if (settings.error || routes.error) throw settings.error ?? routes.error;
    for (const row of settings.data ?? []) if (isAiProvider(row.provider)) config.enabled[row.provider] = row.enabled;
    for (const row of routes.data ?? []) config.routing[row.capability as AiCapability] = row.provider_order;
  } catch (e) {
    console.error("[IA] configuration illisible, ordre par défaut utilisé", e);
  }
  cached = config;
  return config;
}

/** Fournisseurs dont le dernier essai récent a échoué pour une raison de compte (solde, quota, clé). */
async function coolingProviders(capability: AiCapability): Promise<AiProviderId[]> {
  try {
    const db = await admin();
    const { data } = await db
      .from("ai_provider_events")
      .select("provider, ok, message")
      .eq("capability", capability)
      .gt("created_at", new Date(Date.now() - COOLING_MINUTES * 60_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(40);
    const seen = new Set<string>();
    const cooling: AiProviderId[] = [];
    for (const row of data ?? []) {
      if (seen.has(row.provider)) continue;
      seen.add(row.provider);
      if (!row.ok && isAccountFailure(row.message) && isAiProvider(row.provider)) cooling.push(row.provider);
    }
    return cooling;
  } catch {
    return [];
  }
}

type EventRow = { provider: string; capability: string; ok: boolean; message: string | null; duration_ms: number };

async function recordEvents(rows: EventRow[]) {
  if (rows.length === 0) return;
  try {
    const db = await admin();
    const { error } = await db.from("ai_provider_events").insert(rows);
    if (error) console.error("[IA] journal non enregistré", error.message);
  } catch (e) {
    console.error("[IA] journal non enregistré", e);
  }
}

/**
 * Essaie les fournisseurs compatibles, actifs et configurés, dans l'ordre choisi par le fondateur.
 * Un fournisseur désactivé n'est jamais appelé ; une panne ne bloque pas les suivants.
 * Le détail des erreurs va au journal du fondateur, pas à l'utilisateur ; `detailed` (appelant fondateur uniquement)
 * joint la raison de chaque fournisseur au message d'échec.
 */
export async function runRouted<T>(
  capability: AiCapability,
  service: string,
  attempts: RoutedAttempt<T>[],
  options?: { detailed?: boolean },
): Promise<{ provider: string; result: T }> {
  const [config, cooling] = await Promise.all([loadAiConfig(), coolingProviders(capability)]);
  const plan = planProviders({
    order: fullOrder(capability, config.routing[capability]),
    enabled: config.enabled,
    available: attempts.map((a) => a.id),
    cooling,
  });
  const ordered = plan.flatMap((id) => attempts.filter((a) => a.id === id));
  if (ordered.length === 0) {
    throw new Error(`${service} n'est pas disponible : aucun fournisseur actif ne peut traiter cette demande pour le moment.`);
  }
  const events: EventRow[] = [];
  let blocked = false;
  try {
    for (const attempt of ordered) {
      const started = Date.now();
      try {
        const result = await attempt.run();
        events.push({ provider: attempt.id, capability, ok: true, message: null, duration_ms: Date.now() - started });
        return { provider: attempt.provider ?? AI_PROVIDER_LABELS[attempt.id], result };
      } catch (e) {
        const label = attempt.provider ?? AI_PROVIDER_LABELS[attempt.id];
        const message =
          e instanceof Error
            ? e.name === "TimeoutError" || e.name === "AbortError"
              ? `${label} n'a pas répondu à temps.`
              : e.message
            : String(e);
        console.error(`[${service}] ${label} : ${message}`);
        if (/bloqué|modération|filtre de sécurité|refusé ce contenu/i.test(message)) blocked = true;
        events.push({ provider: attempt.id, capability, ok: false, message: message.slice(0, 400), duration_ms: Date.now() - started });
      }
    }
  } finally {
    await recordEvents(events);
  }
  if (options?.detailed && events.length > 0) {
    throw new Error(`${service} a échoué. ${events.map((e) => e.message ?? "").filter(Boolean).join(" · ")}`.slice(0, 700));
  }
  throw new Error(
    blocked
      ? `${service} a échoué : la demande a peut-être été refusée par un filtre de contenu. Reformulez-la.`
      : `${service} est indisponible pour le moment. Réessayez plus tard.`,
  );
}
