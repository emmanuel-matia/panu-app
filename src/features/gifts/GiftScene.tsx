import type { CSSProperties } from 'react';
import { giftSceneConfig } from '@/lib/gifts-rules';
import { GiftArtwork } from './GiftArtwork';
import './gifts.css';

export type GiftSceneArt = { name: string; slug?: string; imageUrl: string | null; animationUrl?: string | null; animation?: string; scene?: string; rarity?: string };

/**
 * Scène animée d'un cadeau : mouvement propre à la scène choisie, teinte propre au cadeau,
 * durée et ampleur selon la rareté. `contained` la rejoue en boucle dans un cadre d'aperçu.
 */
export function GiftScene({ gift, contained = false }: { gift: GiftSceneArt; contained?: boolean }) {
  const config = giftSceneConfig(gift);
  if (config.scene === 'none' || config.scene === 'bloom') return null;
  const style = { '--scene-dur': `${config.durationMs}ms`, '--scene-size': `${config.size}cqmin`, '--n': config.particles } as CSSProperties;
  return <div aria-hidden="true" style={style} className={`panu-scene panu-scene-${config.scene} panu-tint-${config.tint}${config.dim ? ' panu-scene-dim' : ''}${contained ? ' panu-scene-loop' : ''}`}>
    {config.scene === 'reveal' || config.scene === 'portal' ? <span className="panu-scene-rays" /> : null}
    {config.scene === 'portal' ? <><span className="panu-scene-ring panu-scene-ring-1" /><span className="panu-scene-ring panu-scene-ring-2" /></> : null}
    <div className="panu-scene-art">{gift.imageUrl ? <img src={gift.imageUrl} alt="" /> : null}</div>
    {Array.from({ length: config.particles }, (_, i) => <span key={i} className="panu-scene-p" style={{ '--i': i } as CSSProperties} />)}
  </div>;
}

/** Aperçu avant envoi : la vraie scène du cadeau, rejouée en boucle dans un cadre. */
export function GiftPreview({ gift }: { gift: GiftSceneArt }) {
  const config = giftSceneConfig(gift);
  if (config.scene === 'none' || config.scene === 'bloom') return <div className="mx-auto w-40"><GiftArtwork name={gift.name} imageUrl={gift.imageUrl} animationUrl={gift.animationUrl ?? null} animation={gift.animation ?? 'none'} animate large /></div>;
  return <figure className="mx-auto w-full max-w-64">
    <div role="img" aria-label={`Aperçu de l’animation : ${gift.name}`} className="panu-scene-frame"><GiftScene gift={gift} contained /></div>
    <figcaption className="mt-1 text-center text-[11px] text-muted-foreground">Aperçu de l’animation à l’envoi</figcaption>
  </figure>;
}
