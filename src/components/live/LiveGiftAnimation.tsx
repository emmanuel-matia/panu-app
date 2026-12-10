import { Gift } from 'lucide-react';
import { GiftArtwork } from '@/features/gifts/GiftArtwork';
import { GiftScene } from '@/features/gifts/GiftScene';
import { giftSceneConfig } from '@/lib/gifts-rules';

export type LiveGiftAnimationArt = {
  name: string;
  imageUrl: string | null;
  animationUrl: string | null;
  animation: string;
  slug?: string;
  scene?: string;
  rarity?: string;
};

/** Arrivée d'un cadeau déjà persisté ; la rose a une scène dédiée dans le direct. */
export function LiveGiftAnimation({ gift, senderName, coinsSpent, quantity = 1 }: { gift: LiveGiftAnimationArt; senderName: string; coinsSpent: string | null; quantity?: number }) {
  const artwork = <GiftArtwork name={gift.name} imageUrl={gift.imageUrl} animationUrl={gift.animationUrl} animation={gift.animation} animate large={gift.name === 'Rose'} />;
  const caption = <><p className="text-sm font-semibold text-gold">{senderName}</p><p className="text-xs">a envoyé {gift.name}{quantity > 1 ? <b className="ml-1 text-base text-gold">×{quantity}</b> : null}</p>{coinsSpent ? <p className="text-xs">{BigInt(coinsSpent).toLocaleString('fr-FR')} Coins réellement débités</p> : null}</>;

  if (gift.scene === 'bloom' || (!gift.scene && gift.name === 'Rose')) {
    return <div role="status" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div className="panu-live-rose-stage" aria-hidden="true">
        <div className="panu-live-rose-halo" />
        <div className="panu-live-rose-art">{artwork}</div>
        {Array.from({ length: 8 }, (_, index) => <span key={index} className={`panu-live-rose-petal panu-live-rose-petal-${index + 1}`} />)}
      </div>
      <div className="panu-live-gift-caption absolute left-4 top-40 flex max-w-64 items-center gap-3 rounded-2xl border border-gold/40 bg-media-scrim p-3 text-on-media shadow-xl backdrop-blur-md"><Gift className="size-8 shrink-0 text-live-rose" /><div>{caption}</div></div>
    </div>;
  }

  if (giftSceneConfig(gift).scene !== 'none') {
    // Scène plein écran du cadeau, puis la légende (expéditeur, quantité, Coins) par-dessus.
    return <div role="status" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <GiftScene gift={gift} />
      <div className="panu-live-gift-caption absolute left-4 top-40 z-30 flex max-w-64 items-center gap-3 rounded-2xl border border-gold/40 bg-media-scrim p-3 text-on-media shadow-xl backdrop-blur-md"><Gift className="size-8 shrink-0 text-gold" /><div>{caption}</div></div>
    </div>;
  }

  return <div role="status" className="pointer-events-none absolute left-4 top-40 z-20 flex w-64 items-center gap-3 rounded-2xl border border-gold/40 bg-media-scrim p-3 text-on-media shadow-xl backdrop-blur-md"><div className="w-20">{artwork}</div><div>{caption}</div></div>;
}
