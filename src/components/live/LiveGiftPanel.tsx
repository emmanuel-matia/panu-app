import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getGiftCatalogue, getGiftHistory } from '@/lib/gifts.functions';
import { GiftGrid } from '@/features/gifts/GiftGrid';
import { GiftPreview } from '@/features/gifts/GiftScene';
import { GiftComposer } from '@/features/gifts/GiftComposer';
import { GiftHistory } from '@/features/gifts/GiftHistory';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { LiveGiftAnimation } from './LiveGiftAnimation';
import { LiveGiftHistory } from './LiveGiftHistory';

export function LiveGiftPanel({ streamId, host = false }: { streamId: string; host?: boolean }) {
 const [selected, setSelected] = useState<string | null>(null);
 const catalogue = useQuery({ queryKey: ['panu-gifts', 'catalogue'], queryFn: () => getGiftCatalogue(), enabled: !host });
 if (host) return <LiveGiftHistory streamId={streamId} />;
 const gift = catalogue.data?.find((item) => item.id === selected);
 if (gift) return <div className="space-y-3"><Button variant="ghost" size="sm" onClick={() => setSelected(null)}>← Tous les cadeaux</Button><div className="mx-auto w-44"><GiftPreview gift={gift} /></div><h3 className="text-center font-semibold">{gift.name} · {BigInt(gift.price_coins).toLocaleString('fr-FR')} Coins</h3><GiftComposer key={gift.id} giftId={gift.id} available={gift.available} target={{ kind: 'live', targetId: streamId }} quantity onSent={() => setSelected(null)} /></div>;
 return <div>
  {catalogue.isPending ? <p className="text-sm text-muted-foreground">Chargement du catalogue réel…</p> : null}
  {catalogue.isError ? <p role="alert" className="text-sm text-destructive">{catalogue.error.message}</p> : null}
  {catalogue.data?.length ? <GiftGrid gifts={catalogue.data} onSelect={setSelected} /> : null}
  {catalogue.data?.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Aucun cadeau disponible.</p> : null}
 </div>;
}

/** Animation uniquement pour les cadeaux réellement persistés et destinés à ce direct. */
export function LiveGiftArrivals({ streamId }: { streamId: string }) {
 const { user } = useAuth();
 const query = useQuery({ queryKey: ['gift-history', user?.id, 'received', 0], queryFn: () => getGiftHistory({ data: { direction: 'received', offset: 0 } }), enabled: Boolean(user), refetchInterval: 4000 });
 const seen = useRef<Set<string> | null>(null);
 const [current, setCurrent] = useState<NonNullable<typeof query.data>[number] | null>(null);
 useEffect(() => {
  const rows = query.data?.filter((row) => row.target_kind === 'live' && row.target_id === streamId) ?? [];
  if (!query.data) return;
  if (!seen.current) { seen.current = new Set(rows.map((row) => row.id)); return; }
  const known = seen.current;
  const fresh = rows.find((row) => !known.has(row.id));
  rows.forEach((row) => known.add(row.id));
  if (!fresh) return; setCurrent(fresh); const timer = setTimeout(() => setCurrent(null), 4500); return () => clearTimeout(timer);
 }, [query.data, streamId]);
 useEffect(() => { seen.current = null; setCurrent(null); }, [streamId]);
 if (!current) return null;
 return <LiveGiftAnimation gift={{name:current.gift_name,imageUrl:current.imageUrl,animationUrl:current.animationUrl,animation:current.animation}} senderName={current.sender_name} coinsSpent={current.coins_spent} quantity={current.quantity} />;
}
