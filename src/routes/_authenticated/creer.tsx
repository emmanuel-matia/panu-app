import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import {
  ArrowLeft, Camera, Captions, ChevronRight, CirclePlus, Flame, Image as ImageIcon, ImagePlay, LayoutDashboard, LayoutGrid, MoreVertical, Music,
  Play, Plus, Radio, Scissors, Search, Share2, Sparkles, Store, Type, Video, X, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { ProjectsList, useCreationProjects } from "@/components/create/CreationProjects";
import { AppShell } from "@/components/layout/AppShell";
import { TemplateCover } from "@/components/templates/TemplateTile";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import { CREATE_SHORTCUTS, TEMPLATE_TABS, templatesForTab, type StudioEntry, type TemplateTab } from "@/lib/create-hub-rules";
import { shareLink } from "@/lib/share-link";
import { templatesQuery } from "@/lib/templates";
import { compactUses, type TemplateCard } from "@/lib/templates-rules";
import { cn } from "@/lib/utils";

const TrendingFx = lazy(() => import("@/components/create/TrendingFx"));
export const Route = createFileRoute("/_authenticated/creer")({
  validateSearch: (search: Record<string, unknown>): { vue?: "projets" } =>
    search["vue"] === "projets" ? { vue: "projets" } : {},
  head: () => ({
    meta: [
      { title: "Centre de création — PANU" },
      {
        name: "description",
        content:
          "Éditeur de photos, AutoCut, légendes, détourage, collage, modèles et effets : tout pour créer et publier sur PANU.",
      },
      { property: "og:title", content: "Centre de création — PANU" },
      {
        property: "og:description",
        content: "Créez, montez, transformez et partagez vos contenus sur PANU.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CreerPage,
});

/** Écran des projets : reste bleu nuit, comme le Studio. */
const night = "welcome-night min-h-[calc(100dvh-7.5rem)] w-full";

const SHORTCUT_ICON: Record<Exclude<StudioEntry, "effets">, LucideIcon> = {
  photo: ImageIcon, autocut: ImagePlay, legendes: Captions, detourage: Scissors, collage: LayoutDashboard,
};
const iconButton = "flex size-11 items-center justify-center rounded-full";

/** Carte d'un modèle : illustration, titre et nombre réel d'utilisations. */
function TemplateCardLink({ template }: { template: TemplateCard }) {
  return (
    <Link to="/modeles/$slug" params={{ slug: template.slug }} className="relative block w-[31%] min-w-28 shrink-0 snap-start overflow-hidden rounded-2xl bg-muted">
      <div className="relative aspect-[2/3]">
        <TemplateCover template={template} className="absolute inset-0 size-full" />
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-foreground/85 to-transparent p-2 pt-8">
          <p className="line-clamp-2 text-xs leading-tight font-bold text-primary-foreground">{template.title}</p>
          {template.usesTotal > 0 ? (
            <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-foreground/60 px-1.5 py-0.5 text-[0.625rem] font-semibold text-primary-foreground">
              <Play className="size-2.5" fill="currentColor" /> {compactUses(template.usesTotal)}
            </p>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

function CreerPage() {
  const { vue } = Route.useSearch();
  const { user } = useAuth();
  const projects = useCreationProjects();
  const templates = useQuery(templatesQuery(user?.id ?? null));
  const [tab, setTab] = useState<TemplateTab>("pour-toi");

  if (vue === "projets") {
    return (
      <AppShell
        title="Mes projets"
        headerAction={
          <Link to="/creer" aria-label="Retour à Créer">
            <ArrowLeft className="size-5" />
          </Link>
        }
      >
        <div className={night}>
          <div className="mx-auto w-full max-w-2xl px-4 py-5">
            <ProjectsList
              rows={projects.rows}
              loading={projects.loading}
              error={projects.error}
              onRemove={projects.remove}
            />
          </div>
        </div>
      </AppShell>
    );
  }

  const shown = templatesForTab(templates.data ?? [], tab);
  const drafts = projects.rows.length;

  async function share() {
    const outcome = await shareLink({ url: "https://panu.site", title: "Créez vos vidéos et vos photos sur PANU" });
    if (outcome === "copied") toast.success("Lien copié");
    else if (outcome === "failed") toast.error("Le partage n'a pas pu s'ouvrir.");
  }

  return (
    <div className="create-day min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
        <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center px-2 pt-2">
          <Link to="/" aria-label="Fermer" className={iconButton}><X className="size-7" /></Link>
          <h1 className="text-center text-2xl font-black tracking-tight text-primary">PANU</h1>
          <div className="flex">
            <button type="button" aria-label="Partager PANU" onClick={() => void share()} className={iconButton}><Share2 className="size-6" /></button>
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="Plus d'options" className={iconButton}><MoreVertical className="size-6" /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild><Link to="/creer/publier" search={{ mode: "video" }}><Video className="size-4" /> Publier une vidéo</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer/publier" search={{ mode: "photo" }}><ImageIcon className="size-4" /> Publier des photos</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer/publier" search={{ mode: "texte" }}><Type className="size-4" /> Publier un texte</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer/publier" search={{ mode: "story" }}><CirclePlus className="size-4" /> Ajouter une story</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><Link to="/studio-live"><Radio className="size-4" /> Démarrer un LIVE</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/modeles"><Store className="size-4" /> Marketplace Créateurs</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/magic"><Sparkles className="size-4" /> Outils IA · PANU MAGIC</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer/son"><Music className="size-4" /> Importer une musique</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 space-y-4 px-4 pt-2 pb-4">
          <nav aria-label="Outils de création" className="bg-create grid grid-cols-5 rounded-3xl px-1 py-3 text-primary-foreground">
            {CREATE_SHORTCUTS.map((s) => {
              const Icon = SHORTCUT_ICON[s.entry];
              return (
                <Link key={s.entry} to="/creer/montage" search={{ outil: s.entry }} className="flex min-h-16 min-w-0 flex-col items-center gap-1.5 px-0.5 text-center">
                  <Icon className="size-7 shrink-0" strokeWidth={1.8} />
                  <span className="text-[0.6875rem] leading-tight font-semibold text-balance">{s.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
            <Link to="/creer/montage" className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-3xl bg-card p-3 text-center shadow-sm">
              <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground"><Plus className="size-6" strokeWidth={2.6} /></span>
              <span className="text-lg leading-tight font-extrabold">Nouvelle vidéo</span>
            </Link>
            <Link to="/creer" search={{ vue: "projets" }} aria-label={`Brouillons : ${drafts} en cours`} className="flex min-h-24 flex-col items-center justify-center rounded-3xl bg-secondary p-3 text-center text-secondary-foreground">
              <span className="text-2xl leading-none font-black">{drafts}</span>
              <span className="mt-1 text-base font-bold">Brouillons</span>
            </Link>
          </div>

          <section aria-labelledby="creer-modeles">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <h2 id="creer-modeles" className="text-2xl font-black">Modèles</h2>
              <Link to="/modeles" aria-label="Rechercher un modèle" className="flex size-11 items-center justify-center rounded-full bg-card shadow-sm"><Search className="size-5" /></Link>
            </div>
            <div role="tablist" aria-label="Catégories de modèles" className="-mx-4 mt-1 flex gap-1 overflow-x-auto px-4">
              {TEMPLATE_TABS.map((t) => (
                <button
                  key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={cn("relative min-h-11 shrink-0 px-2.5 pb-2 text-sm whitespace-nowrap", tab === t.id ? "font-extrabold text-primary" : "font-medium text-foreground")}
                >
                  {t.label}
                  {tab === t.id ? <span aria-hidden className="absolute inset-x-2.5 bottom-0.5 h-1 rounded-full bg-primary" /> : null}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="mt-2">
              {templates.isPending ? (
                <p className="text-sm text-muted-foreground">Chargement…</p>
              ) : templates.isError ? (
                <p role="alert" className="text-sm text-destructive">Les modèles n'ont pas pu être chargés.</p>
              ) : shown.items.length ? (
                <>
                  {shown.caption ? <p className="mb-2 text-xs text-muted-foreground">{shown.caption}</p> : null}
                  <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
                    {shown.items.map((t) => <TemplateCardLink key={t.id} template={t} />)}
                  </div>
                </>
              ) : (
                <p className="rounded-2xl bg-card px-3 py-4 text-sm text-muted-foreground">{shown.empty}</p>
              )}
            </div>
          </section>

          <section aria-labelledby="creer-effets">
            <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <h2 id="creer-effets" className="flex items-center gap-2 text-lg font-extrabold"><Flame className="size-5 shrink-0 text-destructive" fill="currentColor" /> Effets tendance</h2>
              <Link to="/creer/montage" search={{ outil: "effets" }} className="flex min-h-11 items-center gap-0.5 text-sm font-bold text-primary">Voir plus <ChevronRight className="size-4" /></Link>
            </div>
            <Suspense fallback={<p className="text-sm text-muted-foreground">Chargement…</p>}>
              <TrendingFx />
            </Suspense>
          </section>
        </main>

        <nav aria-label="Caméra ou Créer" className="sticky bottom-0 grid grid-cols-2 gap-2 bg-background/90 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md">
          <Link to="/creer/camera" className="bg-create flex min-h-14 items-center justify-center gap-2 rounded-full text-lg font-extrabold text-primary-foreground">
            <Camera className="size-6" /> CAMÉRA
          </Link>
          <span aria-current="page" className="bg-create flex min-h-14 items-center justify-center gap-2 rounded-full text-lg font-extrabold text-primary-foreground">
            <LayoutGrid className="size-6" /> CRÉER
          </span>
        </nav>
      </div>
    </div>
  );
}
