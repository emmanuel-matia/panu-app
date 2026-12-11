/**
 * File d'attente hors ligne (module pur, testé dans offline-queue.test.ts).
 * Seules des actions légères et rejouables sans risque y entrent : J'aime, enregistrement, commentaire.
 * Rien de financier (Coins, cadeaux, retraits) ni d'envoi de fichier n'est jamais mis en attente.
 */
import { z } from "zod";

export const QUEUE_MAX = 50;
export const QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const toggle = z.object({ kind: z.enum(["like", "save"]), postId: z.string().uuid(), on: z.boolean(), at: z.number() });
const comment = z.object({
  kind: z.literal("comment"),
  id: z.string().min(1),
  postId: z.string().uuid(),
  body: z.string().min(1),
  parentId: z.string().uuid().optional(),
  at: z.number(),
});
const action = z.union([toggle, comment]);
export type QueuedAction = z.infer<typeof action>;

/** Retire les actions trop anciennes et ne garde que les plus récentes. */
export function pruneQueue(queue: QueuedAction[], now: number): QueuedAction[] {
  return queue.filter((a) => now - a.at < QUEUE_TTL_MS).slice(-QUEUE_MAX);
}

/**
 * Ajoute une action. Pour un J'aime ou un enregistrement, seul le dernier état voulu d'une publication est gardé :
 * aimer puis ne plus aimer hors ligne n'envoie qu'une seule demande au retour d'Internet.
 */
export function enqueueAction(queue: QueuedAction[], next: QueuedAction, now: number): QueuedAction[] {
  const kept =
    next.kind === "comment"
      ? queue.filter((a) => !(a.kind === "comment" && a.id === next.id))
      : queue.filter((a) => !(a.kind === next.kind && a.postId === next.postId));
  return pruneQueue([...kept, next], now);
}

export function parseQueue(raw: string | null): QueuedAction[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.flatMap((item) => {
      const r = action.safeParse(item);
      return r.success ? [r.data] : [];
    });
  } catch {
    return [];
  }
}

/** Une panne de réseau garde l'action en attente ; tout autre refus la retire (elle ne passera jamais). */
export function isNetworkFailure(message: string | undefined, online: boolean): boolean {
  if (!online) return true;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message ?? "");
}

export function queueSummary(count: number): string {
  return count === 1 ? "1 action en attente" : `${count} actions en attente`;
}

// --- Stockage sur l'appareil, séparé par compte ---

export const QUEUE_EVENT = "panu-offline-queue";
const key = (userId: string) => `panu-offline-queue:${userId}`;

export function readQueue(userId: string): QueuedAction[] {
  try {
    return pruneQueue(parseQueue(window.localStorage.getItem(key(userId))), Date.now());
  } catch {
    return [];
  }
}

export function writeQueue(userId: string, queue: QueuedAction[]): void {
  try {
    if (queue.length) window.localStorage.setItem(key(userId), JSON.stringify(queue));
    else window.localStorage.removeItem(key(userId));
    window.dispatchEvent(new Event(QUEUE_EVENT));
  } catch {
    /* Stockage indisponible : l'action n'est simplement pas mise en attente. */
  }
}

export function queueAction(userId: string, next: QueuedAction): void {
  writeQueue(userId, enqueueAction(readQueue(userId), next, Date.now()));
}
