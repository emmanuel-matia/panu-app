import type { FeedPost } from "./posts.functions";

/** Stable destinations; personal shortcuts belong in the Plus menu. */
export const HOME_DESTINATIONS = [
  { to: "/", label: "Accueil" },
  { to: "/decouvrir", label: "Découvrir" },
  { to: "/modeles", label: "Modèles" },
  { to: "/creer/camera", label: "Studio" },
  { to: "/live", label: "LIVE" },
  { to: "/profil", label: "Profil" },
] as const;

/** Only real visible sports publications; prefer the requested club, never invent a broadcast. */
export function featuredSport(posts: FeedPost[]): FeedPost | null {
  const sports = posts.filter((post) => post.category === "Sport");
  return sports.find((post) => /barcelona|barcelone|\bfcb\b/i.test(`${post.title} ${post.caption ?? ""}`)) ?? sports[0] ?? null;
}