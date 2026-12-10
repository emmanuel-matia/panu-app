import { Coins } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { giftCategories, giftCategoryLabel, giftRarityLabel } from '@/lib/gifts-rules';
import { GiftArtwork } from './GiftArtwork';

type GridGift = { id: string; name: string; imageUrl: string | null; price_coins: string; category: string; rarity: string; available: boolean };
export const giftRarityClass: Record<string, string> = { commun: 'text-muted-foreground', rare: 'text-accent', epique: 'text-primary', legendaire: 'text-gold', mythique: 'text-gold font-bold' };

/** Grille de choix d'un cadeau, filtrée par catégorie (directs et publications). */
export function GiftGrid({ gifts, onSelect }: { gifts: readonly GridGift[]; onSelect: (id: string) => void }) {
  const [category, setCategory] = useState('all');
  const categories = giftCategories(gifts);
  const shown = category === 'all' ? gifts : gifts.filter((g) => g.category === category);
  return <div className="space-y-2">
    {categories.length > 1 ? <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Catégories de cadeaux">
      {['all', ...categories].map((c) => <Button key={c} type="button" size="sm" variant={category === c ? 'secondary' : 'ghost'} aria-pressed={category === c} className="h-7 shrink-0 rounded-full px-3 text-xs" onClick={() => setCategory(c)}>{c === 'all' ? 'Tous' : giftCategoryLabel(c)}</Button>)}
    </div> : null}
    <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto p-1">{shown.map((item) => <Button key={item.id} variant="outline" className="h-auto flex-col gap-1 p-2" disabled={!item.available} aria-label={`${item.name}, ${item.price_coins} Coins`} onClick={() => onSelect(item.id)}>
      <GiftArtwork name={item.name} imageUrl={item.imageUrl} />
      <span className="whitespace-normal text-xs font-semibold">{item.name}</span>
      <span className="flex items-center gap-1 text-xs text-gold"><Coins className="size-3" />{BigInt(item.price_coins).toLocaleString('fr-FR')}</span>
      <span className={`text-[10px] ${giftRarityClass[item.rarity] ?? ''}`}>{giftRarityLabel(item.rarity)}</span>
    </Button>)}</div>
  </div>;
}
