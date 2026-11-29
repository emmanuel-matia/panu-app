import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Coins, Gift } from 'lucide-react';
import { getGiftCatalogue, getGiftHistory } from '@/lib/gifts.functions';
import type { GiftHistoryEntry } from '@/lib/gifts-data';
import { GiftArtwork } from '@/features/gifts/GiftArtwork';
import { GiftComposer } from '@/features/gifts/GiftComposer';
import { GiftHistory } from '@/features/gifts/GiftHistory';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';

export function LiveGiftPanel({ streamId, host = false }: { streamId: string; host?: boolean }) {
 const [selected, setSelected] = useState<string | null>(null);
 const catalogue = useQuery({ queryKey: ['panu-gifts', 'catalogue'], queryFn: () => getGiftCatalogue(), enabled: !host });
 if (host) return <GiftHistory direction="received" />;
 const gift = catalogue.data?.find((item) => item.id === selected);
 if (gift) return <div className="space-y-3"><Button variant="ghost" size="sm" onClick={() => setSelected(null)}>← Tous les cadeaux</Button><div className="mx-auto w-28"><GiftArtwork name={gift.name} imageUrl={gift.imageUrl} animationUrl={gift.animationUrl} animation={gift.animation} animate /></div><h3 className="text-center font-semibold">{gift.name} · {BigInt(gift.price_coins).toLocaleString('fr-FR')} Coins</h3><GiftComposer key={gift.id} giftId={gift.id} available={gift.available} target={{ kind: 'live', targetId: streamId }} onSent={() => setSelected(null)} /></div>;
 return <div>
  {catalogue.isPending ? <p className="text-sm text-muted-foreground">Chargement du catalogue réel…</p> : null}
  {catalogue.isError ? <p role="alert" className="text-sm text-destructive">{catalogue.error.message}</p> : null}
  <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">{catalogue.data?.map((item) => <Button key={item.id} variant="outline" className="h-auto flex-col p-2" disabled={!item.available} onClick={() => setSelected(item.id)}><GiftArtwork name={item.name} imageUrl={item.imageUrl} /><span className="text-xs font-semibold">{item.name}</span><span className="flex items-center gap-1 text-xs text-gold"><Coins className="size-3" />{BigInt(item.price_coins).toLocaleString('fr-FR')}</span></Button>)}</div>
  {catalogue.data?.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Aucun cadeau disponible.</p> : null}
 </div>;
}

/** Animation uniquement pour les cadeaux réellement persistés et destinés à ce direct. */
export function LiveGiftArrivals({ streamId }: { streamId: string }) {
 const { user } = useAuth();
 const query = useQuery({ queryKey: ['gift-history', user?.id, 'received', 0], queryFn: () => getGiftHistory({ data: { direction: 'received', offset: 0 } }), enabled: Boolean(user), refetchInterval: 4000 });
 const seen = useRef<Set<string> | null>(null);
 const [current, setCurrent] = useState<GiftHistoryEntry | null>(null);
 useEffect(() => {
  const rows = query.data?.filter((row) => row.target_kind === 'live' && row.target_id === streamId) ?? [];
  if (!query.data) return;
  if (!seen.current) { seen.current = new Set(rows.map((row) => row.id)); return; }
  const fresh = rows.find((row) => !seen.current!.has(row.id));
  rows.forEach((row) => seen.current!.add(row.id));
  if (fresh) { setCurrent(fresh); const timer = setTimeout(() => setCurrent(null), 4500); return () => clearTimeout(timer); }
 }, [query.data, streamId]);
 useEffect(() => { seen.current = null; setCurrent(null); }, [streamId]);
 if (!current) return null;
 return <div role="status" className="pointer-events-none absolute left-4 top-40 z-20 flex w-64 items-center gap-3 rounded-2xl border border-gold/40 bg-media-scrim p-3 text-on-media shadow-xl backdrop-blur-md"><div className="w-20"><GiftArtwork name={current.gift_name} imageUrl={current.imageUrl} animationUrl={current.animationUrl} animation={current.animation} animate /></div><div><p className="flex items-center gap-1 text-sm font-semibold text-gold"><Gift className="size-4" />{current.gift_name}</p><p className="text-xs">De {current.sender_name}</p><p className="text-xs">{BigInt(current.coins_spent).toLocaleString('fr-FR')} Coins réellement débités</p></div></div>;
}
