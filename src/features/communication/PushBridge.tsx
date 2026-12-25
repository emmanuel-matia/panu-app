import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ackPush, myPushDevices, registerPush } from '@/lib/push.functions';
import { PushEnableButton } from './PushControls';
import { nativeShell } from '@/lib/native-shell';
import { Button } from '@/components/ui/button';
import { PUSH_SNOOZE_MS, pushOptedOut, pushPrompt, pushSnoozed, type PushPrompt } from '@/lib/push-rules';

export function PushBridge() {
  const { user, loading } = useAuth();
  const register = useServerFn(registerPush), list = useServerFn(myPushDevices), ack = useServerFn(ackPush);
  const qc = useQueryClient();
  const [revision, setRevision] = useState(0), [prompt, setPrompt] = useState<PushPrompt>('');
  useEffect(() => {
    const enabled = () => { setRevision(r => r + 1); setPrompt(''); };
    window.addEventListener('panu-push-enabled', enabled);
    return () => window.removeEventListener('panu-push-enabled', enabled);
  }, []);
  useEffect(() => {
    if (loading || window.top !== window.self || (!('Notification' in window) && !nativeShell())) return;
    let disposed = false, renewing = false;
    let stop: (() => void) | undefined;
    const owner = localStorage.getItem('panu-push-user');
    if (!user) {
      if (owner) void import('@/lib/push.browser').then(p => p.clearPush()).catch(() => undefined);
      setPrompt(''); return;
    }
    const off = () => pushOptedOut(localStorage.getItem(`panu-push-off:${user.id}`));
    const later = () => pushSnoozed(localStorage.getItem(`panu-push-later:${user.id}`), Date.now());
    // L'application Android peut afficher la demande du système sans attendre un geste ; un navigateur exige un appui.
    const shell = nativeShell(), native = !!shell;
    const askedKey = `panu-push-asked:${user.id}`;
    const asked = () => localStorage.getItem(askedKey) === '1';
    async function evaluate() {
      const push = await import('@/lib/push.browser');
      const state = await push.pushPermission();
      const status = shell && state === 'granted' ? await shell.pushStatus().catch(() => null) : null;
      const battery = localStorage.getItem(`panu-battery-done:${user?.id}`) === '1' ? undefined : status?.battery;
      if (!disposed) setPrompt(pushPrompt({ state, native, asked: asked(), optedOut: off(), snoozed: later(), fullScreen: status?.fullScreen, battery }));
      return state;
    }
    void evaluate().catch(() => undefined);
    async function renew() {
      if (!user || disposed || renewing || off()) return;
      renewing = true;
      try {
        const push = await import('@/lib/push.browser');
        const state = await evaluate();
        const ask = native && state === 'default' && !asked();
        if (state !== 'granted' && !ask) return;
        if (owner && owner !== user.id) await push.clearPush();
        const rows = await list();
        const current = localStorage.getItem('panu-push-device');
        const device = rows.find(d => d.id === current);
        if (device && !device.enabled) { localStorage.setItem(`panu-push-off:${user.id}`, 'user'); await push.clearPush(); return; }
        if (ask) localStorage.setItem(askedKey, '1');
        const result = await push.enablePush(ask);
        if (result.status !== 'registered') { if (ask) await evaluate(); return; }
        if (disposed) return;
        const confirmed = await register({ data: { token: result.token, label: push.pushLabel() } });
        if (disposed) return;
        localStorage.setItem('panu-push-user', user.id); localStorage.setItem('panu-push-device', confirmed.deviceId);
        if (!stop) stop = await push.listenForPush(id => {
          void qc.invalidateQueries({ queryKey: ['private-calls'] }); void qc.invalidateQueries({ queryKey: ['direct-conversations'] }); void qc.invalidateQueries({ queryKey: ['notifications'] });
          if (id) void ack({ data: { id, opened: false } }).catch(() => undefined);
        });
        void qc.invalidateQueries({ queryKey: ['push-devices'] });
        if (ask) await evaluate();
      } catch { /* Never claim a failed inscription is active; the settings screen can retry. */ }
      finally { renewing = false; }
    }
    void renew();
    const focus = () => { if (document.visibilityState === 'visible') void renew(); };
    window.addEventListener('online', focus); document.addEventListener('visibilitychange', focus);
    const interval = setInterval(() => void renew(), 24 * 60 * 60 * 1000);
    return () => { disposed = true; stop?.(); clearInterval(interval); window.removeEventListener('online', focus); document.removeEventListener('visibilitychange', focus); };
  }, [user?.id, loading, register, list, ack, qc, revision]);
  if (!prompt || !user) return null;
  const snooze = () => { localStorage.setItem(`panu-push-later:${user.id}`, String(Date.now() + PUSH_SNOOZE_MS)); setPrompt(''); };
  if (prompt === 'battery') return <aside aria-label="Laisser PANU sonner quand il est fermé" className="fixed bottom-24 inset-x-3 z-40 mx-auto max-w-sm space-y-2 rounded-lg border border-primary bg-surface p-4 shadow-lg">
    <p className="text-sm font-semibold">Laissez PANU sonner même fermé</p>
    <p className="text-xs text-muted-foreground">Android limite PANU en arrière-plan sur ce téléphone : un appel peut arriver en retard ou ne pas sonner. Dans la liste qui s’ouvre, choisissez PANU puis « Ne pas optimiser » (ou « Sans restriction »).</p>
    <div className="flex flex-wrap items-start justify-between gap-2"><Button variant="outline" size="sm" onClick={() => void nativeShell()?.openSettings({ target: 'battery' }).catch(() => undefined)}>Ouvrir le réglage</Button><Button variant="ghost" size="sm" onClick={snooze}>Plus tard</Button><Button variant="ghost" size="sm" onClick={() => { localStorage.setItem(`panu-battery-done:${user.id}`, '1'); setPrompt(''); }}>Ne plus afficher</Button></div>
  </aside>;
  if (prompt === 'screen') return <aside aria-label="Afficher les appels PANU sur l’écran verrouillé" className="fixed bottom-24 inset-x-3 z-40 mx-auto max-w-sm space-y-2 rounded-lg border border-primary bg-surface p-4 shadow-lg">
    <p className="text-sm font-semibold">Affichez les appels sur l’écran verrouillé</p>
    <p className="text-xs text-muted-foreground">Votre téléphone sonne déjà. Pour que l’appel s’affiche en plein écran quand il est verrouillé, activez ce réglage Android pour PANU.</p>
    <div className="flex items-start justify-between gap-2"><Button variant="outline" size="sm" onClick={() => void nativeShell()?.openSettings({ target: 'fullScreen' }).catch(() => undefined)}>Ouvrir le réglage</Button><Button variant="ghost" size="sm" onClick={snooze}>Plus tard</Button></div>
  </aside>;
  return <aside aria-label="Autoriser la sonnerie des appels PANU" className="fixed bottom-24 inset-x-3 z-40 mx-auto max-w-sm space-y-2 rounded-lg border border-primary bg-surface p-4 shadow-lg">
    <p className="text-sm font-semibold">Faites sonner ce téléphone quand on vous appelle</p>
    <p className="text-xs text-muted-foreground">Sans cette autorisation, votre téléphone ne sonne pas : vous ne voyez l’appel qu’en ouvrant PANU.</p>
    <div className="flex items-start justify-between gap-2"><PushEnableButton label="Autoriser la sonnerie"/><Button variant="ghost" size="sm" onClick={snooze}>Plus tard</Button></div>
  </aside>;
}
