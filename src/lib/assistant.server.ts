/** PANU Assistant IA : service indépendant des crédits. Chaque demande est comptée et limitée en base (serveur uniquement). */
import { assistantRefusal, type AssistantModelTier } from "./assistant-rules";

export type AssistantOutcome<T> = { value: T; provider: string | null; charsOut: number };

/**
 * Ouvre une demande (assistant activé, limites par heure et par jour du membre), l'exécute puis note le résultat.
 * Aucun crédit n'est débité ni lu : le coût des fournisseurs est porté par PANU et suivi dans l'Espace Fondateur.
 */
export async function withAssistantUsage<T>(
  userId: string,
  kind: "message" | "dictation" | "voice",
  charsIn: number,
  run: (tier: AssistantModelTier) => Promise<AssistantOutcome<T>>,
): Promise<T> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("assistant_begin", { _user: userId, _kind: kind, _chars_in: charsIn });
  if (error) {
    console.error("[Assistant] ouverture refusée", error.message);
    throw new Error(assistantRefusal(""));
  }
  const slot = data as { ok: boolean; reason?: string; id?: number; model_tier?: string };
  if (!slot.ok || typeof slot.id !== "number") throw new Error(assistantRefusal(slot.reason ?? ""));
  const finish = async (ok: boolean, provider: string | null, charsOut: number) => {
    const done = await supabaseAdmin.rpc("assistant_finish", { _id: slot.id as number, _ok: ok, _provider: provider ?? "", _chars_out: charsOut });
    if (done.error) console.error("[Assistant] suivi non enregistré", done.error.message);
  };
  try {
    const outcome = await run(slot.model_tier === "complet" ? "complet" : "rapide");
    await finish(true, outcome.provider, outcome.charsOut);
    return outcome.value;
  } catch (e) {
    await finish(false, null, 0);
    throw e;
  }
}
