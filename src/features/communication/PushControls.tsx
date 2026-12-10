import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, RefreshCw, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { nativeShell } from '@/lib/native-shell';
import { disablePushDevice, myPushDevices, registerPush } from '@/lib/push.functions';

export function PushEnableButton({ label = 'Activer sur ce téléphone' }: { label?: string }) {
  const { user } = useAuth();
  const register = useServerFn(registerPush);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function enable() {
    if (!user || busy) return;
    setBusy(true); setStatus('Inscription de cet appareil…');
    try {
      const { enablePush, pushLabel } = await import('@/lib/push.browser');
      const result = await enablePush();
      if (result.status === 'registered') {
        const confirmed = await register({ data: { token: result.token, label: pushLabel() } });
        localStorage.setItem('panu-push-user', user.id);
        localStorage.setItem('panu-push-device', confirmed.deviceId);
        localStorage.removeItem(`panu-push-off:${user.id}`); localStorage.removeItem(`panu-push-later:${user.id}`);
        setStatus('Appareil inscrit : notifications activées.');
        window.dispatchEvent(new Event('panu-push-enabled'));
        await qc.invalidateQueries({ queryKey: ['push-devices'] });
      } else {
        const messages = { 'not-configured': 'Configuration Firebase incomplète.', unsupported: 'Notifications indisponibles sur ce navigateur. Sur iPhone, ouvrez PANU depuis son icône installée.', 'open-in-new-tab': 'Ouvrez PANU dans son propre onglet ou sur panu.site pour autoriser les notifications.', denied: 'Notifications refusées : autorisez-les dans les réglages du téléphone ou du site.', 'native-not-configured': 'Cette version de l’application ne contient pas encore le service de notification : installez la dernière version de PANU.' };
        const shell = result.status === 'denied' ? nativeShell() : null;
        // Dans l'application, après un refus Android n'affiche plus sa demande : on ouvre directement le bon réglage.
        const opened = shell ? await shell.openSettings({ target: 'notifications' }).then(() => true).catch(() => false) : false;
        setStatus(opened ? 'Activez les notifications de PANU dans le réglage qui vient de s’ouvrir, puis revenez ici.' : messages[result.status]);
      }
    } catch { setStatus('Inscription non confirmée. Vérifiez Internet et réessayez sur PANU publié.'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2"><Button variant="outline" disabled={busy || !user} onClick={() => void enable()}><Bell className="size-4"/>{label}</Button>{status ? <p role="status" className="text-xs text-muted-foreground">{status}</p> : null}</div>;
}

export function PushDeviceSettings() {
  const { user } = useAuth();
  const list = useServerFn(myPushDevices), disable = useServerFn(disablePushDevice);
  const qc = useQueryClient();
  const [current, setCurrent] = useState('');
  const [error, setError] = useState('');
  const devices = useQuery({ queryKey: ['push-devices', user?.id], queryFn: () => list(), enabled: !!user });
  useEffect(() => { const refresh = () => setCurrent(localStorage.getItem('panu-push-device') ?? ''); refresh(); window.addEventListener('panu-push-enabled', refresh); return () => window.removeEventListener('panu-push-enabled', refresh); }, []);
  async function stop(id: string) {
    try {
      await disable({ data: { id } });
      if (id === current && user) {
        localStorage.setItem(`panu-push-off:${user.id}`, 'user');
        window.dispatchEvent(new Event('panu-push-enabled'));
        const { clearPush } = await import('@/lib/push.browser');
        await clearPush().catch(() => undefined);
      }
      await qc.invalidateQueries({ queryKey: ['push-devices'] });
    } catch { setError('Désactivation non confirmée. Réessayez.'); }
  }
  return <div className="space-y-3"><PushEnableButton/>{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Mes appareils</h3><Button size="icon" variant="ghost" aria-label="Actualiser mes appareils" onClick={() => void devices.refetch()}><RefreshCw className="size-4"/></Button></div>
    {devices.isPending ? <p className="text-xs text-muted-foreground">Vérification des inscriptions…</p> : devices.isError ? <p role="alert">Appareils indisponibles.</p> : devices.data?.length ? devices.data.map(d => <div key={d.id} className="flex items-center gap-3 border-b border-border py-2"><Smartphone className="size-4 shrink-0"/><div className="min-w-0 flex-1"><p className="text-sm">{d.label}{d.id === current ? ' · Cet appareil' : ''}</p><p className="text-xs text-muted-foreground">{!d.enabled ? 'Désactivé' : d.expired ? 'Inscription à renouveler' : 'Inscrit et autorisé'} · {new Date(d.updated_at).toLocaleDateString('fr-FR')}</p></div><Button variant="ghost" size="icon" disabled={!d.enabled} aria-label={`Désactiver ${d.label}`} onClick={() => void stop(d.id)}><BellOff className="size-4"/></Button></div>) : <p className="text-xs text-muted-foreground">Aucun appareil inscrit pour ce compte.</p>}
  </div>;
}
