import { useEffect, useState, type ReactNode } from 'react';
import { BellRing, ChevronDown, X } from 'lucide-react';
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
  const forget = () => { localStorage.setItem(`panu-battery-done:${user.id}`, '1'); setPrompt(''); };
  const settings = (target: 'battery' | 'fullScreen') => <Button variant="outline" size="sm" onClick={() => void nativeShell()?.openSettings({ target }).catch(() => undefined)}>Ouvrir le réglage</Button>;
  if (prompt === 'battery') return <PromptBar label="Laisser PANU sonner quand il est fermé" title="Laissez PANU sonner même fermé" onClose={snooze}
    text="Android limite PANU en arrière-plan sur ce téléphone : un appel peut arriver en retard ou ne pas sonner. Dans la liste qui s’ouvre, choisissez PANU puis « Ne pas optimiser » (ou « Sans restriction »).">
    {settings('battery')}<Button variant="ghost" size="sm" onClick={forget}>Ne plus afficher</Button>
  </PromptBar>;
  if (prompt === 'screen') return <PromptBar label="Afficher les appels PANU sur l’écran verrouillé" title="Appels sur l’écran verrouillé" onClose={snooze}
    text="Votre téléphone sonne déjà. Pour que l’appel s’affiche en plein écran quand il est verrouillé, activez ce réglage Android pour PANU.">
    {settings('fullScreen')}
  </PromptBar>;
  return <PromptBar label="Autoriser la sonnerie des appels PANU" title="Faites sonner ce téléphone" onClose={snooze}
    text="Sans cette autorisation, votre téléphone ne sonne pas quand on vous appelle : vous ne voyez l’appel qu’en ouvrant PANU.">
    <PushEnableButton label="Autoriser la sonnerie"/>
  </PromptBar>;
}

/** Bandeau d'une ligne au-dessus de la barre du bas : replié par défaut, il se déplie sur demande et se ferme d'un appui. */
function PromptBar({ label, title, text, onClose, children }: { label: string; title: string; text: string; onClose: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <aside aria-label={label} className="fixed inset-x-2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm rounded-xl border border-border bg-surface/95 shadow-lg backdrop-blur-sm">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center">
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="flex min-h-11 min-w-0 items-center gap-2 px-3 text-left">
        <BellRing className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{title}</span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      <button type="button" aria-label="Fermer ce rappel" onClick={onClose} className="flex size-11 items-center justify-center text-muted-foreground"><X className="size-4" aria-hidden /></button>
    </div>
    {open ? <div className="space-y-2 border-t border-border px-3 py-2.5">
      <p className="text-xs text-muted-foreground">{text}</p>
      <div className="flex flex-wrap items-start gap-2">{children}</div>
    </div> : null}
  </aside>;
}
