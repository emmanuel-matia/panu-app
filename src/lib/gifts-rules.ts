import { z } from 'zod';

export const giftAnimationSchema = z.enum(['none', 'pulse', 'float', 'sparkle']);
export const giftImagePathSchema = z.string().max(400).refine((v) => /^\/__l5e\/assets-v1\/[a-f0-9-]{36}\/[a-zA-Z0-9._-]+$/.test(v) || /^[a-f0-9-]{36}\/gift-[a-f0-9-]{36}\.(webp|png|jpg|gif)$/.test(v), 'Importez une illustration PANU autorisée');
export const GIFT_RARITIES = ['commun', 'rare', 'epique', 'legendaire', 'mythique'] as const;
export const GIFT_SCENES = ['none', 'bloom', 'cross', 'swoop', 'rise', 'burst', 'rain', 'reveal', 'portal'] as const;
export const giftRaritySchema = z.enum(GIFT_RARITIES);
export const giftSceneSchema = z.enum(GIFT_SCENES);
export type GiftRarity = z.infer<typeof giftRaritySchema>;
export type GiftSceneKind = z.infer<typeof giftSceneSchema>;
export const giftConfigSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,79}$/, 'Identifiant : lettres minuscules, chiffres et tirets'),
  name: z.string().trim().min(1).max(80), description: z.string().max(500), image_path: giftImagePathSchema,
  animation: giftAnimationSchema,
  animation_path: z.string().regex(/^[a-f0-9-]{36}\/gift-[a-f0-9-]{36}\.gif$/).nullable(),
  price_coins: z.string().regex(/^[1-9]\d*$/, 'Prix entier positif').refine((v) => /^[1-9]\d*$/.test(v) && BigInt(v) <= 1000000000n, 'Prix entier positif, limité à un milliard de Coins'),
  category: z.string().trim().min(1).max(40), active: z.boolean(), available: z.boolean(), popular: z.boolean(),
  position: z.coerce.number().int().min(0).max(1000000),
  rarity: giftRaritySchema.default('commun'), scene: giftSceneSchema.default('none'),
});
export const giftSchema = giftConfigSchema.extend({ id: z.string().uuid(), created_at: z.string(), updated_at: z.string() });
export type Gift = z.infer<typeof giftSchema>;
export const revenueConfigSchema = z.object({ creator_percent: z.coerce.number().min(0).max(100), panu_percent: z.coerce.number().min(0).max(100), calculation_basis: z.literal('net_verified_after_provider_fees') }).refine((v) => v.creator_percent + v.panu_percent === 100, 'Le partage doit totaliser 100 %');
export const creatorPercentSchema = z.number().min(0).max(100).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001, 'Deux décimales maximum');
export function remainingGiftBalance(balance: string, price: string): string | null {
  const left = BigInt(balance) - BigInt(price);
  return left >= 0n ? left.toString() : null;
}
export const GIFT_QUANTITY_MAX = 99;
export const GIFT_QUANTITY_CHOICES = [1, 5, 10, 20] as const;
/** Quantité entière entre 1 et 99 ; toute autre valeur revient à 1 (le serveur revérifie). */
export function clampGiftQuantity(value: unknown): number {
  const n = typeof value === 'number' ? Math.trunc(value) : Number.NaN;
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, GIFT_QUANTITY_MAX);
}
/** Coût total en Coins : prix unitaire × quantité, sans arrondi ni remise. */
export function giftTotal(price: string, quantity: number): string {
  return (BigInt(price) * BigInt(clampGiftQuantity(quantity))).toString();
}
export function giftOriginLabel(kind: string): string {
  return ({ live: 'Directs', post: 'Publications', profile: 'Profil' } as Record<string,string>)[kind] ?? kind;
}
export function giftMatchesFilter(gift: Gift, filter: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'popular') return gift.popular;
  if (filter === 'animated') return gift.animation !== 'none' || gift.scene !== 'none' || Boolean(gift.animation_path);
  if (filter === 'special') return gift.category === 'special' || gift.slug === 'super-cadeau-panu' || gift.slug === 'cadeau-mystere';
  return gift.category === filter;
}
export function giftCategoryLabel(category: string): string {
  return ({ accessible: 'Simple', populaire: 'Populaire', premium: 'Premium', special: 'Spécial', fleurs: 'Fleurs et amour', animaux: 'Animaux', vehicules: 'Véhicules', prestige: 'Prestige', fete: 'Fête', afrique: 'Afrique', fantastique: 'Fantastique', vip: 'PANU VIP' } as Record<string,string>)[category] ?? category;
}

export function giftRarityLabel(rarity: string): string {
  return ({ commun: 'Commun', rare: 'Rare', epique: 'Épique', legendaire: 'Légendaire', mythique: 'Mythique' } as Record<string,string>)[rarity] ?? rarity;
}
export function giftSceneLabel(scene: string): string {
  return ({ none: 'Aucune', bloom: 'Floraison', cross: 'Traversée de l’écran', swoop: 'Envol', rise: 'Ascension', burst: 'Explosion de lumière', rain: 'Pluie d’or', reveal: 'Apparition majestueuse', portal: 'Portail' } as Record<string,string>)[scene] ?? scene;
}
/** Catégories présentes, dans l'ordre du catalogue. */
export function giftCategories(gifts: readonly { category: string }[]): string[] {
  return [...new Set(gifts.map((g) => g.category))];
}
/** Ampleur de la scène : plus le cadeau est rare, plus elle dure et occupe l'écran. */
const SCENE_TIERS: Record<GiftRarity, { durationMs: number; size: number; particles: number; dim: boolean }> = {
  commun: { durationMs: 3500, size: 38, particles: 8, dim: false },
  rare: { durationMs: 4500, size: 48, particles: 12, dim: false },
  epique: { durationMs: 5500, size: 60, particles: 16, dim: false },
  legendaire: { durationMs: 7000, size: 76, particles: 20, dim: true },
  mythique: { durationMs: 9000, size: 92, particles: 28, dim: true },
};
export type GiftTint = 'gold' | 'fire' | 'ice' | 'violet' | 'blue' | 'rose' | 'green' | 'rainbow';
/** Teinte propre à chaque cadeau ; l'or par défaut. */
const GIFT_TINTS: Record<string, GiftTint> = {
  'petit-coeur': 'rose', 'coeur-rouge': 'rose', bisou: 'rose', fleur: 'rose', 'bouquet-roses': 'rose', 'coeur-anime': 'rose',
  etoile: 'gold', 'etoiles-brillantes': 'blue', surprise: 'violet', 'cadeau-mystere': 'violet', diamant: 'ice', fusee: 'fire', 'super-cadeau-panu': 'violet',
  'cheval-blanc': 'ice', perroquet: 'rainbow', 'aigle-royal': 'green', tigre: 'violet', baleine: 'blue', licorne: 'fire',
  'moto-sport': 'fire', limousine: 'gold', bolide: 'fire', helicoptere: 'blue', croisiere: 'ice', 'voiture-volante': 'violet',
  ballons: 'violet', 'feux-d-artifice': 'rainbow', 'dj-party': 'rose', 'disco-royal': 'rainbow', 'mega-concert': 'blue',
  'arc-en-ciel': 'rainbow', 'chateau-de-glace': 'ice', 'phoenix-eternel': 'fire', 'dragon-celeste': 'blue', 'portail-cosmique': 'blue',
  'univers-eternel': 'fire',
  bouquet: 'rose', glace: 'rainbow', papillon: 'blue', gateau: 'rose', ourson: 'rose', bague: 'violet', galaxie: 'violet', supercar: 'blue', yacht: 'ice',
};
export const GIFT_DEFAULT_SHOW_MS = 4500;
export function giftSceneConfig(gift: { slug?: string; scene?: string; rarity?: string }) {
  const scene = giftSceneSchema.safeParse(gift.scene);
  const rarity = giftRaritySchema.safeParse(gift.rarity);
  const tier = SCENE_TIERS[rarity.success ? rarity.data : 'commun'];
  return { scene: scene.success ? scene.data : 'none' as GiftSceneKind, tint: (gift.slug && GIFT_TINTS[gift.slug]) || 'gold' as GiftTint, ...tier };
}
/** Durée d'affichage d'un cadeau reçu : celle de sa scène, sinon la durée courte habituelle. */
export function giftShowDuration(gift: { slug?: string; scene?: string; rarity?: string } | null | undefined): number {
  if (!gift) return GIFT_DEFAULT_SHOW_MS;
  const config = giftSceneConfig(gift);
  return config.scene === 'none' || config.scene === 'bloom' ? GIFT_DEFAULT_SHOW_MS : config.durationMs;
}
