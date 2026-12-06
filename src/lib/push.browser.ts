import { messagingSenderId } from './push-rules';

const appId = (import.meta.env['VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_APP_ID'] as string | undefined) ?? '';
const vapidKey = (import.meta.env['VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_VAPID_KEY'] as string | undefined) ?? '';
const config = {
  apiKey: (import.meta.env['VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_WEB_API_KEY'] as string | undefined) ?? '',
  projectId: (import.meta.env['VITE_LOVABLE_CONNECTOR_FIREBASE_MESSAGING_PROJECT_ID'] as string | undefined) ?? '',
  appId,
  messagingSenderId: messagingSenderId(appId),
};
export type PushResult =
  | { status: 'registered'; token: string }
  | { status: 'not-configured' | 'unsupported' | 'open-in-new-tab' | 'denied' };

async function messaging() {
  const { getApps, initializeApp } = await import('firebase/app');
  const { getMessaging } = await import('firebase/messaging');
  const app = getApps().find(a => a.name === 'panu-push') ?? initializeApp(config, 'panu-push');
  return getMessaging(app);
}

async function registerBrowser(requestPermission: boolean): Promise<PushResult> {
  if (!config.apiKey || !config.projectId || !appId || !vapidKey || !config.messagingSenderId) return { status: 'not-configured' };
  if (window.top !== window.self) return { status: 'open-in-new-tab' };
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return { status: 'unsupported' };
  const { isSupported, getToken } = await import('firebase/messaging');
  if (!(await isSupported())) return { status: 'unsupported' };
  const permission = Notification.permission === 'granted' ? 'granted' : requestPermission ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return { status: 'denied' };
  const query = new URLSearchParams({ apiKey: config.apiKey, projectId: config.projectId, appId, messagingSenderId: config.messagingSenderId });
  const registration = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${query}`);
  await navigator.serviceWorker.ready;
  const token = await getToken(await messaging(), { vapidKey, serviceWorkerRegistration: registration });
  return token ? { status: 'registered', token } : { status: 'denied' };
}

export async function enablePush(requestPermission = true): Promise<PushResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    registerBrowser(requestPermission),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Inscription Firebase trop longue. Réessayez sur PANU publié.')), 25_000); }),
  ]).finally(() => clearTimeout(timer));
}

export async function clearPush() {
  const { deleteToken, isSupported } = await import('firebase/messaging');
  if (await isSupported()) await deleteToken(await messaging());
}

export async function listenForPush(refresh: (deliveryId?: string) => void) {
  const { onMessage, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) return () => {};
  return onMessage(await messaging(), payload => { refresh(payload.data?.['deliveryId']); });
}