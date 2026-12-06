/* Messaging only: never cache PANU pages or media. */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

function safePath(path) {
  if (path === '/communication' || path === '/notifications') return path;
  if (/^\/messages\?conversation=[0-9a-f-]{36}$/i.test(path) || /^\/(?:live|p)\/[0-9a-f-]{36}$/i.test(path)) return path;
  return '/notifications';
}
async function receipt(data, opened) {
  if (!data?.deliveryId || !data.receiptProof) return;
  try {
    await fetch('/api/public/push/receipt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: data.deliveryId, proof: data.receiptProof, opened }) });
  } catch { /* Offline receipts are not counted as confirmed. */ }
}
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const data = event.notification.data;
    await receipt(data, true);
    const url = new URL(safePath(data?.path), self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) { await existing.navigate(url); await existing.focus(); }
    else await self.clients.openWindow(url);
  })());
});
const params = new URL(self.location).searchParams;
firebase.initializeApp({ apiKey: params.get('apiKey'), projectId: params.get('projectId'), appId: params.get('appId'), messagingSenderId: params.get('messagingSenderId') });
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('install', () => self.skipWaiting());
firebase.messaging().onBackgroundMessage(async payload => {
  const data = payload.data;
  if (!data?.type || !data.deliveryId || !Number.isFinite(Number(data.expiresAt)) || Number(data.expiresAt) <= Date.now()) return;
  await receipt(data, false);
  await self.registration.showNotification(data.title || 'PANU · Nouvelle activité', {
    body: data.type === 'incoming-call' ? `Un appel ${data.kind === 'video' ? 'vidéo' : 'audio'} PANU vous attend.` : 'Ouvrez PANU pour consulter cette activité.',
    icon: '/favicon.png', badge: '/favicon.png', tag: data.deliveryId,
    requireInteraction: data.type === 'incoming-call', data,
  });
});
