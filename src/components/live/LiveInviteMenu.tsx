import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Circle, Copy, ExternalLink, Search, Send, Share2, Smartphone, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { liveInviteCandidates, sendLiveInvitation } from '@/lib/live-invitations.functions';
import { publicInteraction } from '@/lib/public-interactions.functions';
import { shareLink } from '@/lib/share-link';

export function liveInvitationUrl(streamId: string) { return `https://panu.site/live/${streamId}`; }

export function LiveInviteContent({ streamId, title, members = false }: { streamId: string; title: string; members?: boolean }) {
 const url = liveInvitationUrl(streamId);
 const text = `Rejoignez mon direct « ${title || 'Live PANU'} » sur PANU`;
 const [query, setQuery] = useState('');
 const [search, setSearch] = useState('');
 const [invited, setInvited] = useState<Set<string>>(new Set());
 const cache = useQueryClient();
 const candidates = useQuery({
  queryKey: ['live-invite-candidates', streamId, search], enabled: members,
  queryFn: () => liveInviteCandidates({ data: { streamId, query: search } }),
 });
 const [selected, setSelected] = useState<Set<string>>(new Set());
 const invite = useMutation({
  mutationFn: (targetIds: string[]) => sendLiveInvitation({ data: { streamId, targetIds } }),
  onSuccess: (result) => {
   setInvited((old) => { const next = new Set(old); result.sent.forEach((id) => next.add(id)); return next; });
   setSelected(new Set());
   if (result.sent.length) toast.success(`${result.sent.length} invitation(s) envoyée(s). Chaque membre reçoit une notification PANU avec Accepter ou Refuser.`);
   for (const f of result.failed) toast.error(f.reason);
   void cache.invalidateQueries({ queryKey: ['live-invite-candidates', streamId] });
  },
  onError: (error) => toast.error(error.message),
 });
 const toggle = (id: string) => setSelected((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else if (next.size < 10) next.add(id); return next; });
 const record = (channel: string) => { void publicInteraction({ data: { kind: 'live', id: streamId, action: 'share', channel } }).catch(() => undefined); };
 const encodedUrl = encodeURIComponent(url);
 const encodedText = encodeURIComponent(`${text}\n${url}`);
 const external = [
  { name: 'WhatsApp', href: `https://wa.me/?text=${encodedText}` },
  { name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}` },
  { name: 'Telegram', href: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(text)}` },
 ];
 async function copy() {
  try { await navigator.clipboard.writeText(url); record('lien'); toast.success('Lien du LIVE copié.'); }
  catch { toast.error('Copie refusée. Sélectionnez le lien affiché ci-dessous.'); }
 }
 async function native(channel: string) {
  const outcome = await shareLink({ url, title: text });
  if (outcome === 'native') record(channel);
  else if (outcome === 'copied') toast.success('Lien copié : collez-le dans votre application.');
  else if (outcome === 'failed') toast.error('Partage indisponible sur ce navigateur.');
 }
 return <div className="space-y-5">
  <div>
   <h3 className="mb-2 text-sm font-semibold">Inviter depuis vos applications</h3>
   <div className="grid grid-cols-2 gap-2">
    {external.map((item) => <Button key={item.name} variant="outline" asChild><a href={item.href} target="_blank" rel="noopener noreferrer" onClick={() => record(item.name.toLowerCase())}><ExternalLink />{item.name}</a></Button>)}
    <Button variant="outline" onClick={() => void native('messenger')}><Smartphone />Messenger</Button>
    <Button variant="outline" onClick={() => void native('natif')}><Share2 />Autres applications</Button>
    <Button variant="outline" onClick={() => void copy()}><Copy />Copier le lien</Button>
   </div>
   <Input aria-label="Lien d’invitation au LIVE" readOnly value={url} onFocus={(event) => event.target.select()} className="mt-2 text-xs" />
   <p className="mt-2 text-xs text-muted-foreground">Une ouverture ou une invitation ne compte pas comme une arrivée. Seule une session de lecture réelle est enregistrée.</p>
  </div>
  {members ? <div className="space-y-3 border-t border-border pt-4">
   <h3 className="flex items-center gap-2 text-sm font-semibold"><UserPlus className="size-4" />Inviter un membre PANU</h3>
   <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }}>
    <Input aria-label="Rechercher un membre à inviter" value={query} maxLength={64} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou @utilisateur" />
    <Button type="submit" variant="outline" size="icon" aria-label="Rechercher"><Search /></Button>
   </form>
   <div className="max-h-64 space-y-2 overflow-y-auto">
    {candidates.isPending ? <p className="text-sm text-muted-foreground">Chargement des membres…</p> : null}
    {candidates.isError ? <p role="alert" className="text-sm text-destructive">{candidates.error.message}</p> : null}
    {candidates.data?.length === 0 ? <p className="text-sm text-muted-foreground">{search ? 'Aucun membre trouvé.' : 'Vos abonnements apparaîtront ici. Recherchez aussi un membre par son nom.'}</p> : null}
    {candidates.data?.map((member) => { const done = invited.has(member.id) || ['invited','accepted','connected'].includes(member.seat ?? ''); return <label key={member.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-muted p-2">
     <input type="checkbox" className="size-4 accent-primary" disabled={done} checked={done || selected.has(member.id)} onChange={() => toggle(member.id)} aria-label={`Sélectionner ${member.displayName}`} />
     {member.avatarUrl ? <img src={member.avatarUrl} alt="" className="size-9 rounded-full object-cover" /> : <span className="grid size-9 place-items-center rounded-full bg-background font-semibold">{member.displayName.slice(0, 1)}</span>}
     <span className="min-w-0 flex-1 truncate text-sm">{member.displayName}<small className="block text-muted-foreground">@{member.username}</small></span>
     <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">{done ? <><Check className="size-3" />{member.seat === 'connected' ? 'Sur le panel' : 'Invité'}</> : member.watching ? <><Circle className="size-2 fill-primary text-primary" />Regarde le direct</> : null}</span>
    </label>; })}
   </div>
   <Button className="w-full" disabled={!selected.size || invite.isPending} onClick={() => invite.mutate([...selected])}><Send />{invite.isPending ? 'Envoi…' : `Inviter la sélection (${selected.size})`}</Button>
  </div> : null}
 </div>;
}

export function LiveInviteMenu({ streamId, title, members = false }: { streamId: string; title: string; members?: boolean }) {
 const [open, setOpen] = useState(false);
 return <><Button variant="outline" onClick={() => setOpen(true)}><UserPlus />Inviter</Button>
  <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Inviter au LIVE</DialogTitle><DialogDescription>Partagez le lien direct ou envoyez une notification PANU réelle.</DialogDescription></DialogHeader><LiveInviteContent streamId={streamId} title={title} members={members} /></DialogContent></Dialog>
 </>;
}
