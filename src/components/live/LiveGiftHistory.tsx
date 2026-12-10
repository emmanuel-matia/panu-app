import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { liveGiftControl } from '@/lib/live-control.functions';
import { formatGiftMoney } from '@/lib/gifts-data';
import { GiftRevenueSummary } from '@/features/gifts/GiftRevenueSummary';

export function LiveGiftHistory({ streamId }: { streamId: string }) {
  const read = useServerFn(liveGiftControl); const [offset, setOffset] = useState(0);
  const q = useQuery({ queryKey: ['live-gift-control', streamId, offset], queryFn: () => read({ data: { streamId, offset } }), refetchInterval: 10000 });
  return <section className="space-y-3">
    {q.isError ? <p role="alert" className="text-sm text-destructive">Cadeaux non confirmés. {q.error.message}</p> : null}
    {q.isPending ? <p className="text-sm text-muted-foreground">Chargement…</p> : null}
    {q.data ? <><dl className="grid grid-cols-2 gap-3"><div><dt className="text-xs text-muted-foreground">Cadeaux de ce direct</dt><dd className="text-xl font-semibold">{q.data.count}</dd></div><div><dt className="text-xs text-muted-foreground">Coins reçus</dt><dd className="text-xl font-semibold text-gold">{BigInt(q.data.coins).toLocaleString('fr-FR')}</dd></div></dl>
      {q.data.revenues.map(r => <p key={r.currency} className="text-sm">Gains enregistrés · <b className="text-gold">{formatGiftMoney(r.creator_minor, r.exponent, r.currency)}</b></p>)}
      {!q.data.history.length ? <p className="text-sm text-muted-foreground">Aucun cadeau reçu dans ce direct.</p> : <ul className="divide-y divide-border">{q.data.history.map(g => <li key={g.id} className="flex justify-between gap-3 py-2 text-sm"><span className="min-w-0 break-words"><b>{g.sender_name}</b><span className="block text-muted-foreground">{g.gift_name}{g.quantity > 1 ? ` ×${g.quantity}` : ''} · {new Date(g.created_at).toLocaleTimeString('fr-FR')}</span></span><span className="shrink-0 text-gold">{BigInt(g.coins_spent).toLocaleString('fr-FR')} Coins</span></li>)}</ul>}
      <div className="flex justify-end gap-2"><Button size="icon" variant="outline" aria-label="Cadeaux précédents" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}><ChevronLeft /></Button><Button size="icon" variant="outline" aria-label="Cadeaux suivants" disabled={q.data.history.length < 30} onClick={() => setOffset(offset + 30)}><ChevronRight /></Button></div>
    </> : null}
    <GiftRevenueSummary />
  </section>;
}