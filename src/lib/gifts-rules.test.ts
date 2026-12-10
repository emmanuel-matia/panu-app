import { describe, expect, it } from 'vitest';
import catalogue from '@/features/gifts/launch-catalogue.json';
import extension from '@/features/gifts/catalogue-extension.json';
import { giftSceneConfig, giftShowDuration, giftCategories, clampGiftQuantity, creatorPercentSchema, giftConfigSchema, giftTotal, remainingGiftBalance, revenueConfigSchema } from './gifts-rules';
const prices = [
  ['Petit cœur',5],['Cœur rouge',10],['Rose',1],['Étoile',25],['Bisou',30],['Fleur',50],
  ['Bouquet de roses',100],['Trophée',150],['Étoiles brillantes',200],['Cœur animé',250],['Surprise',300],['Cadeau mystère',500],
  ['Couronne',1000],['Diamant',1500],['Fusée',2000],['Lion',3000],['Palais',5000],['Super cadeau PANU',10000],
] as const;
describe('Grille de cadeaux approuvée', () => {
  for (const [name,price] of prices) it(`${name} coûte ${price} Coins`, () => { expect(catalogue.find((g) => g.name === name)?.price_coins).toBe(String(price)); });
  it('contient exactement 18 identifiants uniques', () => { expect(catalogue).toHaveLength(18); expect(new Set(catalogue.map((g) => g.slug)).size).toBe(18); });
  it('rend la rose réelle disponible et animée au prix choisi par le fondateur', () => { const rose=catalogue.find((g)=>g.slug==='rose'); expect(rose).toMatchObject({name:'Rose',price_coins:'1',active:true,available:true,animation:'float'}); });
  it('valide chaque cadeau réel', () => { for (const g of catalogue) expect(giftConfigSchema.safeParse({...g,animation_path:null}).success).toBe(true); });
});
describe('Partage et règles financières', () => {
  it('accepte le partage approuvé 50 % / 50 % sur le net après frais', () => { expect(revenueConfigSchema.parse({creator_percent:50,panu_percent:50,calculation_basis:'net_verified_after_provider_fees'}).creator_percent).toBe(50); });
  it('refuse une base brute ou un taux de conversion inventé', () => { expect(revenueConfigSchema.safeParse({creator_percent:50,panu_percent:50,calculation_basis:'gross'}).success).toBe(false); });
  it('refuse une répartition qui ne totalise pas 100 %', () => { expect(revenueConfigSchema.safeParse({creator_percent:50,panu_percent:60,calculation_basis:'net_verified_after_provider_fees'}).success).toBe(false); });
  it('refuse un pourcentage hors limites ou trop précis', () => { expect(creatorPercentSchema.safeParse(101).success).toBe(false); expect(creatorPercentSchema.safeParse(50.001).success).toBe(false); });
  it('ne permet pas de solde négatif', () => { expect(remainingGiftBalance('4','5')).toBeNull(); expect(remainingGiftBalance('5','5')).toBe('0'); });
  it('refuse un prix nul ou fractionnaire', () => { const g=catalogue[0]; if(!g) throw new Error('Catalogue manquant'); expect(giftConfigSchema.safeParse({...g,animation_path:null,price_coins:'0'}).success).toBe(false); expect(giftConfigSchema.safeParse({...g,animation_path:null,price_coins:'5.5'}).success).toBe(false); });
  it('calcule le coût total : prix du cadeau × quantité', () => { expect(giftTotal('20',5)).toBe('100'); expect(giftTotal('10000',99)).toBe('990000'); expect(giftTotal('20',1)).toBe('20'); });
  it('limite la quantité entre 1 et 99', () => { expect(clampGiftQuantity(0)).toBe(1); expect(clampGiftQuantity(-3)).toBe(1); expect(clampGiftQuantity(250)).toBe(99); expect(clampGiftQuantity(7.9)).toBe(7); expect(clampGiftQuantity('5')).toBe(1); });
  it('signale un solde insuffisant pour le total, pas pour le prix unitaire', () => { expect(remainingGiftBalance('60',giftTotal('20',3))).toBe('0'); expect(remainingGiftBalance('60',giftTotal('20',4))).toBeNull(); });
});

const extensionPrices = [
  ['Cheval blanc',500],['Perroquet',200],['Aigle royal',1500],['Tigre',3000],['Baleine',5000],['Licorne',8888],
  ['Moto sport',699],['Limousine',2500],['Bolide',3999],['Hélicoptère',4999],['Croisière',7999],['Voiture volante',9999],
  ['Montre royale',299],['Sac d’or',500],['Couronne diamant',2000],['Trésor royal',3999],['Villa royale',8888],['Palais impérial',15000],
  ['Ballons',10],['Feux d’artifice',100],['Micro doré',250],['DJ Party',999],['Disco Royal',2999],['Méga concert',9999],
  ['Arc-en-ciel',500],['Château de glace',2999],['Phoenix éternel',7777],['Dragon céleste',12999],['Planète d’or',19999],['Portail cosmique',49999],
  ['Phoenix PANU',69999],['Dragon PANU',79999],['Empire PANU',99999],['Univers éternel',149999],
  ['Glace',10],['Papillon',20],['Gâteau',50],['Ourson',100],['Bague',199],['Chiot',299],['Pluie d’or',500],['Galaxie',1000],['Supercar',1999],['Yacht',2999],['Jet privé',4888],['Bouquet',30],['Masque africain',100],['Tambour royal',250],['Éléphant d’or',999],['Trône africain',2999],['Roi de la savane',5999],['Royaume PANU',19999],
] as const;
describe('Catalogue étendu (prix du document du fondateur)', () => {
  for (const [name,price] of extensionPrices) it(`${name} coûte ${price} Coins`, () => { expect(extension.find((g) => g.name === name)?.price_coins).toBe(String(price)); });
  it('n’a aucun doublon de nom ou d’identifiant avec les 18 cadeaux d’origine', () => {
    const all=[...catalogue,...extension];
    expect(extension).toHaveLength(52);
    expect(new Set(all.map((g)=>g.slug)).size).toBe(70);
    expect(new Set(all.map((g)=>g.name.toLocaleLowerCase('fr'))).size).toBe(70);
  });
  it('valide chaque cadeau et lui donne une vraie scène animée', () => { for (const g of extension) { expect(giftConfigSchema.safeParse({...g,animation_path:null}).success).toBe(true); expect(g.scene).not.toBe('none'); } });
  it('range les nouveaux cadeaux dans neuf catégories', () => { expect(giftCategories(extension).sort()).toEqual(['accessible','afrique','animaux','fantastique','fete','populaire','prestige','vehicules','vip']); });
});
describe('Scènes des cadeaux', () => {
  it('dure et grandit avec la rareté', () => {
    const commun=giftSceneConfig({scene:'rise',rarity:'commun'}), mythique=giftSceneConfig({scene:'portal',rarity:'mythique'});
    expect(commun.durationMs).toBe(3500); expect(mythique.durationMs).toBe(9000);
    expect(mythique.size).toBeGreaterThan(commun.size); expect(mythique.dim).toBe(true); expect(commun.dim).toBe(false);
  });
  it('garde le cadeau affiché le temps de sa scène', () => {
    expect(giftShowDuration({scene:'portal',rarity:'mythique'})).toBe(9000);
    expect(giftShowDuration({scene:'none',rarity:'mythique'})).toBe(4500);
    expect(giftShowDuration(undefined)).toBe(4500);
  });
  it('retombe sur une valeur sûre si la scène ou la rareté est inconnue', () => { expect(giftSceneConfig({scene:'x',rarity:'y'})).toMatchObject({scene:'none',durationMs:3500,tint:'gold'}); });
});
