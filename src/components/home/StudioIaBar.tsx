import { Link } from "@tanstack/react-router";
import { ArrowRight, Bot, Clapperboard, Film, ImageIcon, Mic, Music2, PenLine, Sparkles, type LucideIcon } from "lucide-react";

import type { StudioTool } from "@/lib/media-rules";

const TOOLS: { tool: StudioTool; label: string; icon: LucideIcon }[] = [
  { tool: "image", label: "Image", icon: ImageIcon },
  { tool: "video", label: "Vidéo", icon: Film },
  { tool: "musique", label: "Musique", icon: Music2 },
  { tool: "voix", label: "Voix", icon: Mic },
  { tool: "texte", label: "Texte", icon: PenLine },
];

/** Raccourcis Studio IA compacts, intégrés en haut de l'accueil (plus de barre flottante). */
export function StudioIaBar() {
  return (
    <section aria-label="Studio IA" className="px-0 py-1.5">
      <div className="border-y border-primary/30 bg-surface-gradient px-3 py-2.5">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <p className="flex min-w-0 items-center gap-1.5 truncate text-xl font-bold text-foreground">
            <Sparkles className="size-4 shrink-0 text-gold" />
            <span className="truncate">Studio IA</span>
          </p>
          <Link
            to="/creer/video"
            search={{ mode: "ai" }}
            className="flex shrink-0 items-center gap-1 text-xs font-semibold text-accent"
          >
            Accéder <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {TOOLS.map((t) => (
            <Link
              key={t.tool}
              to="/creer/video"
              search={{ mode: "ai", outil: t.tool }}
              aria-label={`${t.label} IA`}
              className="flex flex-col items-center gap-1 rounded-lg border border-border bg-surface py-3 text-foreground hover:bg-muted"
            >
              <t.icon className="size-5 text-accent" strokeWidth={1.75} />
              <span className="text-[0.625rem] font-medium">{t.label}</span>
            </Link>
          ))}
          <Link to="/creer/video" aria-label="Montage" className="flex flex-col items-center gap-1 rounded-lg border border-border bg-surface py-3 text-foreground hover:bg-muted"><Clapperboard className="size-5 text-accent" /><span className="text-[0.625rem] font-medium">Montage</span></Link>
        </div>
        <Link to="/assistant" className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-primary/40 bg-surface px-3 py-2.5 text-foreground hover:bg-muted">
          <Bot className="size-5 text-accent" strokeWidth={1.75} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">Assistant IA</span>
            <span className="block truncate text-xs text-muted-foreground">Questions, devoirs, TFC, rédaction</span>
          </span>
          <ArrowRight className="size-4 text-accent" />
        </Link>
      </div>
    </section>
  );
}
