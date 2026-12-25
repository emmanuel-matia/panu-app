/** Dernière conversation ouverte avec PANU Assistant IA sur cet appareil, pour la retrouver en rouvrant la fenêtre. */
const KEY = "panu-assistant-conversation";
const UUID = /^[0-9a-f-]{36}$/i;

export function readAssistantSession(userId: string): string | undefined {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return undefined;
    const [owner, id] = raw.split(":");
    return owner === userId && id && UUID.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export function saveAssistantSession(userId: string, conversationId: string | undefined) {
  try {
    if (conversationId) window.localStorage.setItem(KEY, `${userId}:${conversationId}`);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible : la conversation reste dans « Mes conversations » */
  }
}
