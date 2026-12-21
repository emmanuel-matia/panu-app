import { Link } from "@tanstack/react-router";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";

import { MAGIC_BANNER_KEY, magicBannerVisible } from "@/lib/magic-rules";

/** Invitation à essayer la vidéo par IA, en haut du fil. Fermée une fois, elle ne revient plus sur cet appareil. */
export function MagicBanner() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      setVisible(magicBannerVisible(window.localStorage.getItem(MAGIC_BANNER_KEY)));
    } catch {
      setVisible(true);
    }
  }, []);
  if (!visible) return null;

  const close = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(MAGIC_BANNER_KEY, "1");
    } catch {
      // Stockage indisponible : la bannière reste fermée jusqu'au prochain chargement.
    }
  };

  return (
    <aside aria-label="PANU MAGIC" className="px-3 pt-2">
      <div className="relative overflow-hidden rounded-2xl border border-electric/40 bg-surface-gradient p-3.5 pr-11 shadow-glow">
        <span aria-hidden className="pointer-events-none absolute -top-10 -right-8 size-32 rounded-full bg-brand opacity-25 blur-2xl" />
        <button type="button" onClick={close} aria-label="Fermer ce message" className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </button>
        <p className="flex items-center gap-1.5 text-[0.625rem] font-extrabold tracking-widest text-accent uppercase">
          <Sparkles aria-hidden className="size-3.5" /> PANU MAGIC
        </p>
        <h2 className="mt-1 text-base leading-snug font-extrabold text-foreground">Et si ton idée devenait une vidéo ? ✨</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Décris ton idée et laisse PANU IA donner vie à ta créativité. Crée, imagine et découvre tout ce que l'intelligence
          artificielle peut faire.
        </p>
        <Link to="/creer/video" search={{ mode: "ai", outil: "video" }} className="magic-button mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold">
          Créer une vidéo avec l'IA <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </aside>
  );
}
