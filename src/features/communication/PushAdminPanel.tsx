import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { adminPushStatus, configurePushDispatch } from '@/lib/push.functions';

export function PushAdminPanel({ founder }: { founder: boolean }) {
  const get = useServerFn(adminPushStatus), configure = useServerFn(configurePushDispatch);
  const data = useQuery({ queryKey: ['admin-push-status'], queryFn: () => get() });
  const [error, setError] = useState('');
  const values = data.data && typeof data.data === 'object' && !Array.isArray(data.data) ? data.data : {};
  const metrics = [ ['registered','Appareils inscrits'], ['enabled','Inscriptions actives'], ['expired','Inscriptions expirées'], ['pending','Alertes en attente'], ['accepted','Acceptées par Firebase'], ['received','Réceptions confirmées'], ['opened','Notifications touchées'], ['errors','Erreurs d’envoi'], ['expired_events','Alertes expirées'] ];
  async function connect() { try { await configure(); await data.refetch(); } catch { setError('Configuration serveur non confirmée. Réessayez.'); } }
  return <section className="border-t border-border pt-4 space-y-3"><div className="flex items-center justify-between"><h2 className="text-base font-semibold">Notifications · appareils et envois</h2><Button variant="ghost" size="icon" aria-label="Actualiser les notifications" onClick={() => void data.refetch()}><RefreshCw className="size-4"/></Button></div>
    {data.isError || error ? <p role="alert" className="text-sm text-destructive">{error || 'Suivi des notifications indisponible.'}</p> : data.isPending ? <p>Vérification…</p> : <><p className="text-sm text-muted-foreground">{values['configured'] ? 'Envoi automatique configuré.' : 'Envoi automatique à configurer après publication.'}</p><dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">{metrics.map(([key,label]) => <div key={key} className="border-b border-border py-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-xl font-semibold">{key && typeof values[key] === 'number' ? String(values[key]) : '—'}</dd></div>)}</dl><p className="text-xs text-muted-foreground">Une acceptation Firebase ne prouve pas la réception sur le téléphone. Les réceptions confirmées nécessitent un retour de l’appareil.</p></>}
    {founder ? <Button variant="outline" onClick={() => void connect()}>Configurer l’envoi sur PANU publié</Button> : null}
    {Array.isArray(values['recent_errors']) ? values['recent_errors'].map((v,i) => v && typeof v === 'object' && !Array.isArray(v) ? <p key={i} className="text-xs text-destructive">{String(v['error_code'] ?? 'Erreur')} · {String(v['provider_status'] ?? '')} · {String(v['created_at'] ?? '')}</p> : null) : null}
  </section>;
}
