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
    'incoming-call': 'PANU · Appel entrant', 'missed-call': 'PANU · Appel manqué',
    message: 'PANU · Nouveau message', live_invite: 'PANU · Invitation LIVE',
    live_started: 'PANU · Direct en cours', follow: 'PANU · Nouvel abonné',
    comment: 'PANU · Nouveau commentaire', mention: 'PANU · Mention', like: 'PANU · J’aime',
    gift: 'PANU · Cadeau reçu', referral: 'PANU · Parrainage',
  };
  return titles[type] ?? 'PANU · Nouvelle activité';
}