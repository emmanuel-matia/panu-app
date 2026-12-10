import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callReach, pushOptedOut, pushSnoozed, PUSH_SNOOZE_MS } from './push-rules';

type Shown = { title: string; tag: string; data: { type: string } };
const CALL = '11111111-2222-4333-8444-555555555555';

function loadWorker() {
  const shown: Shown[] = [];
  const calls: string[] = [];
  let visible = false;
  let handler: ((payload: { data: Record<string, string> }) => Promise<void>) | undefined;
  const self = {
    location: 'https://panu.site/firebase-messaging-sw.js?apiKey=a&projectId=p&appId=i&messagingSenderId=1',
    addEventListener: () => undefined,
    registration: {
      showNotification: async (title: string, o: { tag: string; data: { type: string } }) => {
        calls.push(o.data.type);
        const i = shown.findIndex(n => n.tag === o.tag);
        if (i >= 0) shown.splice(i, 1);
        shown.push({ title, tag: o.tag, data: o.data });
      },
      getNotifications: async ({ tag }: { tag: string }) => shown.filter(n => n.tag === tag).map(n => ({ ...n, close: () => shown.splice(shown.indexOf(n), 1) })),
    },
    clients: { matchAll: async () => (visible ? [{ visibilityState: 'visible' }] : []), claim: async () => undefined },
    skipWaiting: () => undefined,
  };
  const firebase = { initializeApp: () => undefined, messaging: () => ({ onBackgroundMessage: (h: typeof handler) => { handler = h; } }) };
  const code = readFileSync('public/firebase-messaging-sw.js', 'utf8');
  new Function('self', 'importScripts', 'firebase', 'fetch', code)(self, () => undefined, firebase, async () => ({ ok: true }));
  if (!handler) throw new Error('worker handler missing');
  const push = handler;
  return { shown, calls, push, setVisible: (v: boolean) => { visible = v; } };
}
const incoming = () => ({ data: { type: 'incoming-call', callId: CALL, deliveryId: 'd', receiptProof: 'p', expiresAt: String(Date.now() + 45_000), title: 'Awa', body: 'Appel audio entrant' } });

describe('sonnerie d’appel dans le navigateur', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-10T12:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('relance l’alerte toutes les 5 secondes tant que l’appel sonne, puis s’arrête avant l’expiration', async () => {
    const w = loadWorker();
    const done = w.push(incoming());
    await vi.advanceTimersByTimeAsync(0);
    expect(w.calls).toEqual(['incoming-call']);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(w.calls.length).toBe(3);
    await vi.advanceTimersByTimeAsync(60_000);
    await done;
    expect(w.calls.length).toBe(8); // 0 s puis toutes les 5 s jusqu'à 35 s : jamais après 40 s
  });

  it('cesse de sonner dès que l’appel est décroché, refusé ou terminé', async () => {
    const w = loadWorker();
    const done = w.push(incoming());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(w.calls.length).toBe(2);
    w.shown.length = 0; // notification fermée
    await vi.advanceTimersByTimeAsync(30_000);
    await done;
    expect(w.calls.length).toBe(2);
  });

  it('cesse de sonner quand l’appel devient manqué ou quand PANU est à l’écran', async () => {
    const w = loadWorker();
    const done = w.push(incoming());
    await vi.advanceTimersByTimeAsync(0);
    const missed = w.push({ data: { ...incoming().data, type: 'missed-call' } });
    await vi.advanceTimersByTimeAsync(30_000);
    await Promise.all([done, missed]);
    expect(w.calls).toEqual(['incoming-call', 'missed-call']);

    const w2 = loadWorker();
    const d2 = w2.push(incoming());
    await vi.advanceTimersByTimeAsync(0);
    w2.setVisible(true);
    await vi.advanceTimersByTimeAsync(30_000);
    await d2;
    expect(w2.calls.length).toBe(1);
  });
});

describe('inscription de l’appareil aux alertes', () => {
  it('seul un refus explicite bloque ; « Plus tard » ne reporte que de 24 h', () => {
    expect(pushOptedOut('user')).toBe(true);
    expect(pushOptedOut('true')).toBe(false);
    expect(pushOptedOut(null)).toBe(false);
    const now = 1_000_000;
    expect(pushSnoozed(String(now + PUSH_SNOOZE_MS), now + PUSH_SNOOZE_MS - 1)).toBe(true);
    expect(pushSnoozed(String(now + PUSH_SNOOZE_MS), now + PUSH_SNOOZE_MS)).toBe(false);
    expect(pushSnoozed(null, now)).toBe(false);
  });
  it('indique à l’appelant si le téléphone appelé peut sonner', () => {
    expect(callReach(0, 0, 0)).toBe('none');
    expect(callReach(1, 0, 0)).toBe('sent');
    expect(callReach(1, 1, 0)).toBe('sent');
    expect(callReach(1, 1, 1)).toBe('ring' + 'ing');
  });
});
