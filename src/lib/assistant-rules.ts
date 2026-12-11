/** Règles de l'Assistant IA PANU (sans dépendance navigateur/serveur). */

export const ASSISTANT_MESSAGE_MAX = 4000;
/** Nombre de messages précédents relus pour garder le fil de la conversation. */
export const ASSISTANT_HISTORY = 20;
export const ASSISTANT_ATTACHMENT_MAX_BYTES = 4 * 1024 * 1024;
export const ASSISTANT_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const ASSISTANT_CONVERSATIONS_SHOWN = 50;

export function attachmentProblem(mime: string, bytes: number): string | null {
  if (!(ASSISTANT_ATTACHMENT_TYPES as readonly string[]).includes(mime)) return "Joignez une image (JPEG, PNG, WebP) ou un document PDF.";
  if (bytes > ASSISTANT_ATTACHMENT_MAX_BYTES) return "Ce fichier dépasse 4 Mo.";
  return null;
}

/** Titre d'une conversation : début de la première question, sur une ligne. */
export function conversationTitle(message: string): string {
  const line = message.replace(/\s+/g, " ").trim();
  if (!line) return "Nouvelle conversation";
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}

/** Garde les derniers échanges pour la continuité, sans dépasser la limite. */
export function recentTurns<T>(messages: readonly T[], max = ASSISTANT_HISTORY): T[] {
  return messages.slice(Math.max(0, messages.length - max));
}
