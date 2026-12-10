/* Messaging only: never cache PANU pages or media. */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function safePath(path) {
  if (path === '/communication' || path === '/notifications') return path;
  if (/^\/messages\?conversation=[0-9a-f-]{36}$/i.test(path) || /^\/(?:live|p)\/[0-9a-f-]{36}$/i.test(path)) return path;
  return '/notifications';
}
function post(url, body) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
async function receipt(data, opened) {
  if (!data?.deliveryId || !data.receiptProof) return;
  try { await post('/api/public/push/receipt', { id: data.deliveryId, proof: data.receiptProof, opened }); }
  catch { /* Offline receipts are not counted as confirmed. */ }
}
async function closeCall(callId) {
  const shown = await self.registration.getNotifications({ tag: `call-${callId}` });
  shown.forEach(n => n.close());
}
// Un navigateur ne joue qu'un son par notification : l'alerte d'appel est donc relancée tant que l'appel sonne.
const RING_EVERY = 5000, RING_MAX = 40000;
async function ring(title, options, callId, expiresAt) {
  const tag = `call-${callId}`;
  const until = Math.min(expiresAt, Date.now() + RING_MAX);
  await self.registration.showNotification(title, options);
  while (Date.now() + RING_EVERY < until) {
    await new Promise(resolve => setTimeout(resolve, RING_EVERY));
    const shown = await self.registration.getNotifications({ tag });
    // Décroché, refusé, terminé, manqué ou écarté : on ne sonne plus.
    if (!shown.some(n => n.data?.type === 'incoming-call')) return;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // PANU est à l'écran : c'est lui qui sonne.
    if (windows.some(client => client.visibilityState === 'visible')) return;
    await self.registration.showNotification(title, options);
  }
}
self.addEventListener('notificationclick', event => {
  const data = event.notification.data;
  const action = event.action;
  event.notification.close();
  event.waitUntil((async () => {
    const call = data?.type === 'incoming-call' && UUID.test(data.callId || '');
    if (call && action === 'decline') {
      // Refus sans ouvrir PANU : la preuve de livraison identifie le destinataire.
      try { await post('/api/public/push/call-action', { id: data.deliveryId, proof: data.receiptProof, action: 'decline' }); } catch { /* l'appel expirera côté serveur */ }
      return;
    }
    await receipt(data, true);
    const accept = call && action === 'accept';
    const url = new URL(accept ? `/communication#decrocher=${data.callId}` : safePath(data?.path), self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing && call) { if (accept) existing.postMessage({ type: 'panu-accept-call', callId: data.callId }); await existing.focus(); }
    else if (existing) { await existing.navigate(url); await existing.focus(); }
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
  const icon = typeof data.avatar === 'string' && data.avatar.startsWith('https://') ? data.avatar : '/favicon.png';
  const title = data.title || 'PANU · Nouvelle activité';
  const body = data.body || 'Ouvrez PANU pour consulter cette activité.';
  const hasCall = UUID.test(data.callId || '');
  if (data.type === 'call-ended') {
    // L'appel a été décroché ailleurs, refusé ou annulé : la sonnerie s'arrête sur cet appareil.
    if (!hasCall) return;
    const tag = `call-${data.callId}`;
    const shown = await self.registration.getNotifications({ tag });
    if (!shown.length) return;
    await self.registration.showNotification(title, { body, icon, badge: '/favicon.png', tag, silent: true, data });
    await new Promise(resolve => setTimeout(resolve, 2000));
    await closeCall(data.callId);
    return;
  }
  await receipt(data, false);
  if (data.type === 'incoming-call' && hasCall) {
    await ring(title, {
      body, icon, badge: '/favicon.png', tag: `call-${data.callId}`, renotify: true, requireInteraction: true,
      vibrate: [800, 400, 800, 400, 800, 400, 800],
      actions: [{ action: 'accept', title: 'Décrocher' }, { action: 'decline', title: 'Refuser' }], data,
    }, data.callId, Number(data.expiresAt));
    return;
  }
  if (data.type === 'missed-call' && hasCall) {
    // Remplace la notification d'appel entrant par l'appel manqué.
    await self.registration.showNotification(title, { body, icon, badge: '/favicon.png', tag: `call-${data.callId}`, renotify: true, data });
    return;
  }
  if (data.type === 'message' && UUID.test(data.conversationId || '')) {
    const tag = `msg-${data.conversationId}`;
    const previous = await self.registration.getNotifications({ tag });
    const count = (Number(previous[0]?.data?.count) || 0) + 1;
    await self.registration.showNotification(title, {
      body: count > 1 ? `${count} nouveaux messages · ${body}` : body,
      icon, badge: '/favicon.png', tag, renotify: true, vibrate: [200, 100, 200], data: { ...data, count },
    });
    return;
  }
  await self.registration.showNotification(title, { body, icon, badge: '/favicon.png', tag: data.deliveryId, data });
});
