import { useEffect, useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { myLiveInvites } from '@/lib/live-invitations.functions';
import { panelCommand } from '@/lib/live-panel.functions';

/** Single private panel doorbell per member: shows real LIVE invitations on any page, with Accept / Refuse. */
export function LiveInviteBridge() {
 const { user } = useAuth();
 const navigate = useNavigate();
 const list = useServerFn(myLiveInvites), command = useServerFn(panelCommand);
 const shown = useRef(new Set<string>());
 useEffect(() => {
  if (!user) return;
  let cancelled = false;
  const check = () => void list().then((rows) => {
   if (cancelled) return;
   const onPage = window.location.pathname;
   for (const r of rows) {
    if (shown.current.has(r.streamId) || onPage === `/live/${r.streamId}`) continue;
    shown.current.add(r.streamId);
    toast(`PANU LIVE : ${r.hostName} vous invite à rejoindre son direct.`, {
     id: `live-invite-${r.streamId}`, duration: 300000, ...(r.title ? { description: r.title } : {}),
     action: { label: 'Accepter', onClick: () => void navigate({ to: '/live/$streamId', params: { streamId: r.streamId }, search: { rejoindre: true } }) },
     cancel: { label: 'Refuser', onClick: () => void command({ data: { streamId: r.streamId, action: 'reject' } }).catch(() => toast.error('Refus non enregistré.')) },
    });
   }
  }).catch(() => undefined);
  const ch = supabase.channel(`panu-panel:${user.id}`, { config: { private: true } })
   .on('broadcast', { event: 'panel_changed' }, () => { window.dispatchEvent(new Event('panu-panel-changed')); check(); })
   .subscribe((status) => { if (status === 'SUBSCRIBED') check(); });
  return () => { cancelled = true; void supabase.removeChannel(ch); };
 }, [user?.id, list, command, navigate]); // eslint-disable-line react-hooks/exhaustive-deps
 return null;
}
