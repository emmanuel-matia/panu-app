import { signStoragePaths } from "./supabase-public.server";

/** Côté des vignettes de produits (px). */
export const MARKET_THUMB_PX = 480;

type Json = Record<string, unknown>;

/** Signe une liste de chemins `videos` appartenant chacun à son vendeur ; renvoie chemin → lien. */
export async function signMarket(items: { path: unknown; ownerId: unknown }[], thumb?: number): Promise<(path: unknown) => string | null> {
  const owned = items
    .filter((i): i is { path: string; ownerId: string } => typeof i.path === "string" && typeof i.ownerId === "string")
    .map((i) => ({ path: i.path, ownerId: i.ownerId }));
  const map = owned.length ? await signStoragePaths("videos", owned, undefined, thumb) : new Map<string, string>();
  return (path) => (typeof path === "string" ? (map.get(path) ?? null) : null);
}

/** Ajoute `image_url` à des cartes (produits, lignes de panier, articles) dont `image` est un chemin. */
export async function withImages<T extends Json>(rows: T[], owner: (row: T) => unknown): Promise<(T & { image_url: string | null })[]> {
  const url = await signMarket(rows.map((r) => ({ path: r["image"], ownerId: owner(r) })), MARKET_THUMB_PX);
  return rows.map((r) => ({ ...r, image_url: url(r["image"]) }));
}
