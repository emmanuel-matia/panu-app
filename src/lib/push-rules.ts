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