export const LIVE_COMMENT_MAX = 500;
export const LIVE_COMMENT_INTERVAL_SECONDS = 3;
export const LIVE_VIEWER_TTL_MS = 15_000;
export const LIVE_PANEL_MAX_GUESTS = 10;
/** Seule l'API serveur LiveKit n'a pas de participant émetteur : les invités ne peuvent pas fabriquer un cadeau. */
export function isServerGiftBroadcast(message: { t: string; id?: unknown; giftId?: unknown }, participantId: string | undefined): message is { t: 'gift'; id: string; giftId: string; sender?: unknown; coinsSpent?: unknown; quantity?: unknown } {
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 return participantId===undefined && message.t==='gift' && typeof message.id==='string' && uuid.test(message.id) && typeof message.giftId==='string' && uuid.test(message.giftId);
}
/** Quantité annoncée par le serveur avec un cadeau ; toute valeur douteuse s'affiche comme 1. */
export function giftBroadcastQuantity(value: unknown): number {
 return typeof value==='number' && Number.isInteger(value) && value>=1 && value<=99 ? value : 1;
}
export function panelGridClass(count: number, layout: 'grid' | 'panel' = 'grid'): string {
 if (layout === 'panel' || count > 4) return 'grid-cols-3';
 return count <= 1 ? 'grid-cols-1' : 'grid-cols-2';
}
export function liveViewIdentity(userId: string | null, visitorSessionId: string): string {
 if (!visitorSessionId) throw new Error('Session visiteur requise.');
 return userId ? `user:${userId}` : `visitor:${visitorSessionId}`;
}
export function watchIdentity(userId: string | null, tokenHash: string): string { return userId ?? tokenHash; }
export function isWatchingLive(state: { playing: boolean; paused: boolean; connected: boolean; visible: boolean; readyState: number }): boolean {
  return state.playing && !state.paused && state.connected && state.visible && state.readyState >= 3;
}
export function liveAndroidIntent(streamId: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(streamId)) throw new Error('Direct invalide.');
  const fallback = encodeURIComponent(`https://panu.site/live/${streamId}`);
  return `intent://panu.site/live/${streamId}#Intent;scheme=https;package=site.panu.app;S.browser_fallback_url=${fallback};end`;
}
export function activeViewer(lastSeen: string | null, leftAt: string | null, now: number): boolean {
  return !leftAt && Boolean(lastSeen && now - Date.parse(lastSeen) < LIVE_VIEWER_TTL_MS);
}
export function liveStatus(status: string, heartbeat: string, now: number): 'live' | 'paused' | 'ended' {
  if (status === 'ended' || now - Date.parse(heartbeat) >= 60_000) return 'ended';
  return status === 'paused' ? 'paused' : 'live';
}
export function liveShareTitle(s: { status: string; hostDisplayName: string; title: string }): string {
  return `PANU — ${s.status === 'ended' ? 'DIRECT TERMINÉ' : s.status === 'paused' ? 'EN PAUSE' : 'EN DIRECT'} · ${s.hostDisplayName} · ${s.title}`;
}
export function validLiveTracks(tracks: { mid: string; kind: string }[]): boolean {
  return tracks.some(t => t.kind === 'video') && new Set(tracks.map(t => t.kind)).size === tracks.length && new Set(tracks.map(t => t.mid)).size === tracks.length;
}
/** Une même personne qui recharge la page n'est pas annoncée de nouveau avant ce délai. */
export const LIVE_ARRIVAL_QUIET_MS = 120_000;
export const LIVE_ARRIVAL_NAME_MAX = 60;
/**
 * Nom diffusé à tout le direct à l'arrivée d'un membre : le nom est choisi par le membre, donc on en retire
 * les liens, adresses et caractères invisibles ; s'il ne reste rien de lisible, l'annonce reste anonyme.
 */
export function safeArrivalName(raw: string | null | undefined): string {
 const fallback = 'Membre PANU';
 const clean = (raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim();
 if (!clean) return fallback;
 if (/(https?:\/\/|www\.|@[\w-]+\.|\b[\w-]+\.(com|net|org|site|app|io|me|ly|xyz|info|cd|fr|co|ru|cn|tk|top|link|shop)\b|\+?\d[\d\s().-]{7,}\d)/i.test(clean)) return fallback;
 return clean.slice(0, LIVE_ARRIVAL_NAME_MAX).trim() || fallback;
}
/** Annonce d'arrivée : première venue dans ce direct, ou retour après une vraie absence. */
export function shouldAnnounceArrival(previousSeenAt: string | null, nowMs: number) {
 if (!previousSeenAt) return true;
 const t = Date.parse(previousSeenAt);
 return !Number.isFinite(t) || nowMs - t >= LIVE_ARRIVAL_QUIET_MS;
}
/** Comme les cadeaux : seule l'annonce émise par le serveur (sans participant émetteur) est affichée. */
export function isServerArrivalBroadcast(message: { t: string; key?: unknown; name?: unknown }, participantId: string | undefined): message is { t: 'arrival'; key: string; name: string } {
 return participantId===undefined && message.t==='arrival' && typeof message.key==='string' && /^[0-9a-f-]{8,64}$/i.test(message.key) && typeof message.name==='string' && message.name.trim().length>0 && message.name.length<=LIVE_ARRIVAL_NAME_MAX;
}
