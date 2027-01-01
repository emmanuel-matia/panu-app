export function messagingSenderId(appId: string | undefined): string {
  return appId?.match(/^1:(\d+):web:.+$/)?.[1] ?? '';
}

export function stalePushToken(status: number, body: string): boolean {
  // INVALID_ARGUMENT alone can describe an invalid payload, not a stale device.
  if (status !== 400 && status !== 404) return false;
  try {
    const parsed = JSON.parse(body) as { error?: { details?: { errorCode?: string }[] } };
    return parsed.error?.details?.some(d => d.errorCode === 'UNREGISTERED') ?? false;
  } catch { return false; }
}

export function callPushData(id: string, kind: 'audio' | 'video', createdAt: string) {
  return { type: 'incoming-call', callId: id, kind, expiresAt: String(Date.parse(createdAt) + 45_000) };
}

export function safePushPath(path: string): string {
  if (path === '/communication' || path === '/notifications') return path;
  if (/^\/messages\?conversation=[0-9a-f-]{36}$/i.test(path) || /^\/(?:live|p)\/[0-9a-f-]{36}$/i.test(path)) return path;
  return '/notifications';
}

export function pushTitle(type: string): string {
  const titles: Record<string, string> = {
    'incoming-call': 'PANU · Appel entrant', 'missed-call': 'PANU · Appel manqué', 'call-ended': 'PANU · Appel terminé',
    message: 'PANU · Nouveau message', live_invite: 'PANU · Invitation LIVE',
    live_started: 'PANU · Direct en cours', follow: 'PANU · Nouvel abonné',
    comment: 'PANU · Nouveau commentaire', mention: 'PANU · Mention', like: 'PANU · J’aime',
    gift: 'PANU · Cadeau reçu', referral: 'PANU · Parrainage',
    new_post: 'PANU · Nouvelle publication', contest_win: 'PANU · Concours gagné',
    group_invite: 'PANU · Invitation à un groupe', group_request: 'PANU · Demande d’adhésion', group_accept: 'PANU · Demande acceptée',
    group_post: 'PANU · Nouvelle publication du groupe', group_role: 'PANU · Rôle modifié',
  };
  return titles[type] ?? 'PANU · Nouvelle activité';
}

/** Texte affiché dans la notification ; l'aperçu d'un message n'est fourni que si le destinataire l'autorise. */
export function pushBody(type: string, kind: string, preview: string | null): string {
  const call = kind === 'video' ? 'vidéo' : 'audio';
  if (type === 'incoming-call') return `Appel ${call} entrant`;
  if (type === 'missed-call') return `Appel ${call} manqué`;
  if (type === 'call-ended') return 'Appel terminé';
  if (type === 'message') return preview?.trim() ? preview.trim().slice(0, 120) : 'Nouveau message';
  return 'Ouvrez PANU pour consulter cette activité.';
}

export function messagePreview(message: { body: string | null; voice_path: string | null; post_id: string | null }, allowed: boolean): string | null {
  if (!allowed) return null;
  if (message.voice_path) return '🎤 Message vocal';
  if (message.body?.trim()) return message.body.trim().slice(0, 120);
  return message.post_id ? 'Publication partagée' : null;
}

/** Statuts d'appel pour lesquels chaque type d'alerte reste légitime. */
export function callPushAllowed(type: string, status: string): boolean {
  if (type === 'incoming-call') return status === 'ringing';
  if (type === 'missed-call') return status === 'missed';
  if (type === 'call-ended') return status !== 'ringing' && status !== 'missed';
  return true;
}


/** Refus explicite des alertes sur cet appareil. L'ancienne valeur 'true' (« Plus tard » ou inscription expirée) ne bloque plus rien. */
export function pushOptedOut(flag: string | null): boolean {
  return flag === 'user';
}

export const PUSH_SNOOZE_MS = 24 * 60 * 60 * 1000;
/** « Plus tard » ne reporte la demande que d'une journée. */
export function pushSnoozed(until: string | null, now: number): boolean {
  const t = Number(until);
  return until !== null && Number.isFinite(t) && t > now;
}

export type CallReach = 'none' | 'sent' | 'ringing';
/** Ce que l'appelant peut savoir : aucun appareil inscrit, alerte envoyée, ou alerte reçue par un appareil. */
export function callReach(devices: number, accepted: number, received: number): CallReach {
  if (received > 0) return 'ringing';
  return devices > 0 || accepted > 0 ? 'sent' : 'none';
}

export type PushPrompt = '' | 'push' | 'screen' | 'battery';
/**
 * Demande à afficher : 'push' = autoriser la sonnerie, 'screen' = autoriser l'appel plein écran (Android 14+),
 * 'battery' = lever la restriction de batterie d'Android pour PANU.
 * Dans l'application, la demande du système passe d'abord (asked=false) ; un refus n'est jamais définitif,
 * seuls la désactivation choisie et « Plus tard » la masquent.
 */
export function pushPrompt(o: { state: 'granted' | 'denied' | 'default' | 'unsupported'; native: boolean; asked: boolean; optedOut: boolean; snoozed: boolean; fullScreen: boolean | undefined; battery?: boolean | undefined }): PushPrompt {
  if (o.optedOut || o.snoozed || o.state === 'unsupported') return '';
  // 'battery' : Android restreint PANU en arrière-plan, ce qui peut retarder ou bloquer la sonnerie application fermée.
  if (o.state === 'granted') return !o.native ? '' : o.fullScreen === false ? 'screen' : o.battery === false ? 'battery' : '';
  if (o.native) return o.asked || o.state === 'denied' ? 'push' : '';
  return o.state === 'default' ? 'push' : '';
}

/**
 * Un téléphone inscrit continue de sonner même si PANU n'a pas été ouvert depuis longtemps : la limite suit celle de
 * Firebase (270 jours sans activité) ; une inscription réellement morte est supprimée dès que Firebase la refuse.
 * Même durée dans `my_push_devices` et `admin_push_status` (base).
 */
export const PUSH_DEVICE_MAX_AGE_MS = 270 * 86400_000;
