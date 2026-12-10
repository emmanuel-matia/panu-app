import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ackPush, myPushDevices, registerPush } from '@/lib/push.functions';
import { PushEnableButton } from './PushControls';
import { nativeShell } from '@/lib/native-shell';
import { Button } from '@/components/ui/button';

export function PushBridge() {
  const { user, loading } = useAuth();
  const register = useServerFn(registerPush), list = useServerFn(myPushDevices), ack = useServerFn(ackPush);
  const qc = useQueryClient();
  const [revision, setRevision] = useState(0), [prompt, setPrompt] = useState(false);
  useEffect(() => {
    const enabled = () => { setRevision(r => r + 1); setPrompt(false); };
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
      setPrompt(false); return;
    }
    const off = () => localStorage.getItem(`panu-push-off:${user.id}`) === 'true';
    void import('@/lib/push.browser').then(p => p.pushPermission()).then(state => { if (!disposed) setPrompt(state === 'default' && !off()); }).catch(() => undefined);
    async function renew() {
      if (!user || disposed || renewing || off()) return;
      renewing = true;
      try {
        const push = await import('@/lib/push.browser');
        if ((await push.pushPermission()) !== 'granted') return;
        if (owner && owner !== user.id) await push.clearPush();
        const rows = await list();
        const current = localStorage.getItem('panu-push-device');
        const device = rows.find(d => d.id === current);
        if (device && !device.enabled) { localStorage.setItem(`panu-push-off:${user.id}`, 'true'); await push.clearPush(); return; }
        const result = await push.enablePush(false);
        if (disposed || result.status !== 'registered') return;
        const confirmed = await register({ data: { token: result.token, label: push.pushLabel() } });
        if (disposed) return;
        localStorage.setItem('panu-push-user', user.id); localStorage.setItem('panu-push-device', confirmed.deviceId);
        if (!stop) stop = await push.listenForPush(id => {
          void qc.invalidateQueries({ queryKey: ['private-calls'] }); void qc.invalidateQueries({ queryKey: ['direct-conversations'] }); void qc.invalidateQueries({ queryKey: ['notifications'] });
          if (id) void ack({ data: { id, opened: false } }).catch(() => undefined);
        });
        void qc.invalidateQueries({ queryKey: ['push-devices'] });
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
  return <aside aria-label="Autoriser les notifications PANU" className="fixed bottom-24 inset-x-3 z-40 mx-auto max-w-sm border border-border bg-surface p-3 rounded-lg shadow-lg"><div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold">Recevoir les alertes PANU sur cet appareil ?</p><Button variant="ghost" size="sm" onClick={() => { localStorage.setItem(`panu-push-off:${user.id}`, 'true'); setPrompt(false); }}>Plus tard</Button></div><PushEnableButton label="Autoriser les notifications"/></aside>;
}
