/**
 * Pont vers l'application Android PANU (site.panu.app). Aucune dépendance native dans le site :
 * l'enveloppe Capacitor injecte `window.Capacitor` ; absent, PANU fonctionne comme dans un navigateur.
 */
export type NativeContact = { name: string; numbers: string[] };
export type NativePermission = 'granted' | 'denied' | 'prompt';
type NativeShell = {
  pushStatus(): Promise<{ available: boolean; permission: NativePermission; fullScreen?: boolean; /** Vrai si Android ne restreint pas PANU en arrière-plan ; absent avant le code 10. */ battery?: boolean }>;
  /** Absent des versions antérieures au code 5 : toujours appeler avec `.catch`. */
  openSettings(options: { target: 'notifications' | 'fullScreen' | 'battery' | 'calls' | 'messages' | 'app' }): Promise<void>;
  requestPush(options: { request: boolean }): Promise<{ available: boolean; permission: NativePermission; token?: string }>;
  deleteToken(): Promise<void>;
  callState(options: { callId: string; ringing: boolean; active: boolean }): Promise<{ notified?: boolean } | undefined>;
  readContacts(): Promise<{ permission: NativePermission; contacts: NativeContact[] }>;
  /** Envoi d'un fichier à une autre application (absent avant le code 11) : début, morceaux en base64, puis ouverture. */
  shareFileBegin?(options: { name: string }): Promise<void>;
  shareFileAppend?(options: { data: string }): Promise<void>;
  /** `direct` : TikTok ou YouTube installé et ouvert directement ; sinon le choix d'application d'Android. */
  shareFileSend?(options: { mime: string; target: 'tiktok' | 'youtube' | 'any'; title: string }): Promise<{ opened: boolean; direct: boolean }>;
  /** Enregistrement dans le dossier PANU du téléphone (absent avant le code 12) : début, morceaux en base64, fin vérifiée. */
  saveFileBegin?(options: { name: string; mime: string; size: number }): Promise<void>;
  saveFileAppend?(options: { data: string }): Promise<{ bytes: number }>;
  saveFileEnd?(): Promise<{ uri: string; bytes: number; folder: string }>;
  saveFileAbort?(): Promise<void>;
  openFile?(options: { uri: string; mime: string }): Promise<{ opened: boolean }>;
  /** État sonore du téléphone, en lecture seule (absent avant le code 12). */
  soundStatus?(): Promise<NativeSoundStatus>;
};
export type NativeChannelState = { enabled: boolean; sound: boolean; vibration: boolean };
export type NativeSoundStatus = { ringer: 'silent' | 'vibrate' | 'normal'; dnd: boolean; vibrator: boolean; calls: NativeChannelState; messages: NativeChannelState };

export function nativeShell(): NativeShell | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.['PanuNative'];
  return plugin ? (plugin as NativeShell) : null;
}

/** Identifiant d'appel à décrocher, transmis par une notification (`#decrocher=<id>`). */
export function acceptHash(hash: string): string | null {
  return hash.match(/^#decrocher=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i)?.[1] ?? null;
}
