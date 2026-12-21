import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Captions,
  GraduationCap,
  ImagePlus,
  Image as ImageIcon,
  Languages,
  Lightbulb,
  Mic,
  Music,
  PenLine,
  Sparkles,
  Type,
  Wand2,
  type LucideIcon,
} from "lucide-react";

import { CreditsBadge } from "@/components/ai/CreditsBadge";
import { AppShell } from "@/components/layout/AppShell";
import { AI_CREDIT_COSTS } from "@/lib/credits";
import { MAGIC_TOOLS, type MagicTool } from "@/lib/magic-rules";

export const Route = createFileRoute("/_authenticated/magic")({
  head: () => ({
    meta: [
      { title: "PANU MAGIC — l'intelligence artificielle de PANU" },
      { name: "description", content: "Créez des vidéos, des images, des musiques et des textes avec l'intelligence artificielle de PANU, et posez vos questions à l'Assistant IA." },
      { property: "og:title", content: "PANU MAGIC — l'intelligence artificielle de PANU" },
      { property: "og:description", content: "Décrivez votre idée : PANU MAGIC en fait une vidéo, une image, une musique ou un texte." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MagicPage,
});

const ICONS: Record<string, LucideIcon> = {
  assistant: Bot,
  image: ImageIcon,
  redaction: PenLine,
  traduction: Languages,
  etudes: GraduationCap,
  idees: Lightbulb,
  musique: Music,
  voix: Mic,
  createurs: Wand2,
  "sous-titres": Captions,
};

const tile = "flex min-h-[4.5rem] min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-left";

function ToolBody({ tool }: { tool: MagicTool }) {
  const Icon = ICONS[tool.id] ?? Sparkles;
  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
        <Icon aria-hidden className="size-5" strokeWidth={1.9} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm leading-tight font-semibold text-foreground">{tool.label}</span>
        <span className="mt-0.5 block text-[0.6875rem] leading-tight text-muted-foreground">{tool.hint}</span>
      </span>
    </>
  );
}

function ToolTile({ tool }: { tool: MagicTool }) {
  const t = tool.target;
  if (t.kind === "soon") {
    return (
      <div aria-disabled className={`${tile} opacity-60`}>
        <ToolBody tool={tool} />
        <span className="ml-auto shrink-0 rounded-full border border-border px-2 py-0.5 text-[0.625rem] font-semibold text-muted-foreground">Bientôt</span>
      </div>
    );
  }
  if (t.kind === "assistant") {
    return (
      <Link to="/assistant" search={t.question ? { q: t.question } : {}} className={tile}>
        <ToolBody tool={tool} />
      </Link>
    );
  }
  if (t.kind === "templates") {
    return (
      <Link to="/modeles" className={tile}>
        <ToolBody tool={tool} />
      </Link>
    );
  }
  return (
    <Link to="/creer/video" search={{ mode: "ai", outil: t.outil }} className={tile}>
      <ToolBody tool={tool} />
    </Link>
  );
}

const videoChoice = "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-background/25 px-3 text-sm font-bold text-primary-foreground ring-1 ring-primary-foreground/30";

function MagicPage() {
  return (
    <AppShell
      title="PANU MAGIC"
      headerAction={
        <Link to="/" aria-label="Retour à l'accueil" className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground">
          <ArrowLeft className="size-4" strokeWidth={1.75} />
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-4">
        <header>
          <h1 className="flex items-center gap-2 text-xl leading-tight font-extrabold">
            <Sparkles aria-hidden className="size-5 text-accent" /> PANU <span className="text-brand">MAGIC</span>
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">L'intelligence artificielle de PANU, pour créer, apprendre et imaginer.</p>
        </header>

        <section aria-label="Générer une vidéo avec l'IA" className="relative overflow-hidden rounded-3xl bg-brand p-4 text-primary-foreground shadow-glow">
          <p className="text-[0.625rem] font-extrabold tracking-widest uppercase opacity-90">Vidéo par IA</p>
          <h2 className="mt-1 text-lg leading-snug font-extrabold">Et si ton idée devenait une vidéo ? ✨</h2>
          <p className="mt-1 text-xs leading-relaxed opacity-90">
            Décris une scène ou choisis une photo à animer. {AI_CREDIT_COSTS.video} crédits par vidéo, rendus si la création échoue ;
            rien n'est lancé avant ta confirmation.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link to="/creer/video" search={{ mode: "ai", outil: "video" }} className={videoChoice}>
              <Type aria-hidden className="size-4" /> Texte vers vidéo
            </Link>
            <Link to="/creer/video" search={{ mode: "ai", outil: "video", source: "image" }} className={videoChoice}>
              <ImagePlus aria-hidden className="size-4" /> Image vers vidéo
            </Link>
          </div>
          <Link to="/creer/video" search={{ mode: "ai", outil: "video" }} className="mt-3 inline-flex items-center gap-1 text-xs font-bold underline-offset-4 hover:underline">
            Créer une vidéo avec l'IA <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </section>

        <CreditsBadge />

        <section aria-label="Outils IA">
          <h2 className="mb-2 text-sm font-bold text-foreground">Tous les outils</h2>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            {MAGIC_TOOLS.map((tool) => (
              <ToolTile key={tool.id} tool={tool} />
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
