/* Messaging only: never cache PANU pages or media. */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('/communication', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) { await existing.navigate(url); await existing.focus(); }
    else await self.clients.openWindow(url);
  })());
});

const params = new URL(self.location).searchParams;
firebase.initializeApp({ apiKey: params.get('apiKey'), projectId: params.get('projectId'), appId: params.get('appId'), messagingSenderId: params.get('messagingSenderId') });
firebase.messaging().onBackgroundMessage(payload => {
  const data = payload.data;
  if (data?.type !== 'incoming-call' || !/^[0-9a-f-]{36}$/i.test(data.callId ?? '') || Number(data.expiresAt) <= Date.now() || !Number.isFinite(Number(data.expiresAt))) return;
  return self.registration.showNotification(`PANU · Appel ${data.kind === 'video' ? 'vidéo' : 'audio'}`, {
    body: 'Un appel PANU vous attend.', icon: '/favicon.png', badge: '/favicon.png',
    tag: data.callId, requireInteraction: true, data: { callId: data.callId },
  });
});