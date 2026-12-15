import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Camera,
  CirclePlus,
  Clapperboard,
  Flame,
  FolderOpen,
  History,
  Image as ImageIcon,
  Music,
  Rocket,
  Sparkles,
  Store,
  Type,
  Video,
  type LucideIcon,
} from "lucide-react";

import {
  ProjectsList,
  RecentProjects,
  useCreationProjects,
} from "@/components/create/CreationProjects";
import { AppShell } from "@/components/layout/AppShell";
import { TemplateTile } from "@/components/templates/TemplateTile";
import { useAuth } from "@/hooks/useAuth";
import { templatesQuery } from "@/lib/templates";
import {
  mostUsedTemplates,
  newTemplates,
  popularTemplates,
  type TemplateCard,
} from "@/lib/templates-rules";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/creer")({
  validateSearch: (search: Record<string, unknown>): { vue?: "projets" } =>
    search["vue"] === "projets" ? { vue: "projets" } : {},
  head: () => ({
    meta: [
      { title: "Centre de création — PANU" },
      {
        name: "description",
        content:
          "Studio de montage, Caméra PANU, Studio IA, modèles et projets en cours : tout pour créer et publier sur PANU.",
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

type Tone = "montage" | "camera" | "ia" | "market" | "projects";

function SpaceCard({
  tone,
  icon: Icon,
  chip,
  title,
  detail,
  wide = false,
}: {
  tone: Tone;
  icon: LucideIcon;
  chip: string;
  title: string;
  detail: string;
  wide?: boolean;
}) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "create-card flex h-full min-w-0 rounded-2xl p-4",
        wide ? "items-center gap-4" : "flex-col gap-3",
      )}
    >
      <span
        className={cn(
          "create-card-chip flex shrink-0 items-center justify-center rounded-2xl",
          wide ? "size-16" : "size-12",
        )}
      >
        <Icon className={wide ? "size-9" : "size-7"} strokeWidth={1.6} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="create-card-chip inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[0.625rem] font-semibold tracking-wide uppercase">
          {chip}
        </span>
        <span className={cn("mt-1 block leading-tight font-bold", wide ? "text-xl" : "text-base")}>
          {title}
        </span>
        <span className="mt-0.5 block text-xs leading-snug opacity-90">{detail}</span>
      </span>
      <span
        className={cn(
          "create-card-arrow flex size-8 shrink-0 items-center justify-center rounded-full",
          wide ? "" : "mt-auto self-end",
        )}
      >
        <ArrowRight className="size-4" strokeWidth={2.5} />
      </span>
    </span>
  );
}

function QuickIcon({
  icon: Icon,
  label,
  className,
}: {
  icon: LucideIcon;
  label: string;
  className: string;
}) {
  return (
    <>
      <span className={cn("flex size-14 items-center justify-center rounded-full", className)}>
        <Icon className="size-6" strokeWidth={1.9} />
      </span>
      <span className="text-xs font-semibold text-foreground">{label}</span>
    </>
  );
}

const quick = "flex min-h-11 min-w-0 flex-col items-center gap-2 rounded-xl py-1 text-center";
const panel = "rounded-2xl border border-border bg-surface p-4";

function SectionTitle({
  icon: Icon,
  children,
  action,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-[0.9375rem] leading-tight font-bold">
        <Icon className="size-5 shrink-0 text-accent" />
        <span className="min-w-0">{children}</span>
      </h2>
      {action}
    </div>
  );
}

/** Le Centre de création reste bleu nuit (dégradé bleu / violet) quel que soit le thème du membre. */
const night = "welcome-night min-h-[calc(100dvh-7.5rem)] w-full";

const seeAll = "flex min-h-9 items-center gap-1 text-xs font-semibold text-accent";

/** Tendances réelles : utilisations de la semaine, sinon du total, sinon les nouveautés (annoncées comme telles). */
function creativeTrends(list: TemplateCard[]): { caption: string; items: TemplateCard[] } {
  const popular = popularTemplates(list, 8);
  if (popular.length) return { caption: "Les plus utilisés cette semaine", items: popular };
  const used = mostUsedTemplates(list, 8);
  if (used.length) return { caption: "Les plus utilisés", items: used };
  return { caption: "Nouveaux modèles", items: newTemplates(list, 8) };
}

function CreerPage() {
  const { vue } = Route.useSearch();
  const { user } = useAuth();
  const projects = useCreationProjects();
  const templates = useQuery(templatesQuery(user?.id ?? null));

  if (vue === "projets") {
    return (
      <AppShell
        title="Mes projets"
        headerAction={
          <Link to="/creer" aria-label="Retour au Centre de création">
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

  const trends = creativeTrends(templates.data ?? []);

  return (
    <AppShell title="Créer">
      <div className={night}>
        <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-5">
          <header>
            <h1 className="text-2xl leading-tight font-extrabold">
              Centre de <span className="text-brand">création</span>
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Créez. Montez. Transformez. Partagez.
            </p>
          </header>

          <section aria-label="Espaces de création" className="grid grid-cols-2 gap-3">
            <Link to="/creer/montage" className="col-span-2 block">
              <SpaceCard
                wide
                tone="montage"
                icon={Clapperboard}
                chip="Studio professionnel"
                title="Studio de montage"
                detail="Assemblez vidéos et photos : formats, transitions, zooms, textes, musique."
              />
            </Link>
            <Link to="/creer/camera" className="block">
              <SpaceCard
                tone="camera"
                icon={Camera}
                chip="Caméra"
                title="Caméra PANU"
                detail="Prenez des photos et des vidéos."
              />
            </Link>
            <Link to="/creer/video" search={{ mode: "ai" }} className="block">
              <SpaceCard
                tone="ia"
                icon={Sparkles}
                chip="IA"
                title="Studio IA"
                detail="Vidéos, images, musiques, chansons et voix."
              />
            </Link>
            <Link to="/modeles" className="block">
              <SpaceCard
                tone="market"
                icon={Store}
                chip="Marketplace"
                title="Marketplace Créateurs"
                detail="Découvrez et réutilisez les modèles PANU."
              />
            </Link>
            <Link to="/creer" search={{ vue: "projets" }} className="block">
              <SpaceCard
                tone="projects"
                icon={FolderOpen}
                chip={projects.rows.length ? `${projects.rows.length} en cours` : "Brouillons"}
                title="Mes projets"
                detail="Brouillons et montages en cours."
              />
            </Link>
          </section>

          <section aria-label="Publier un contenu rapidement" className={panel}>
            <SectionTitle icon={Rocket}>Publier un contenu rapidement</SectionTitle>
            <div className="grid grid-cols-4 gap-1">
              <Link to="/creer/video" className={quick}>
                <QuickIcon
                  icon={Video}
                  label="Vidéo / Reel"
                  className="bg-primary text-primary-foreground"
                />
              </Link>
              <Link to="/creer/publication" search={{ type: "photos" }} className={quick}>
                <QuickIcon
                  icon={ImageIcon}
                  label="Photos"
                  className="bg-electric text-electric-foreground"
                />
              </Link>
              <Link to="/creer/publication" search={{ type: "texte" }} className={quick}>
                <QuickIcon icon={Type} label="Texte" className="bg-accent text-accent-foreground" />
              </Link>
              <Link to="/creer/story" className={quick}>
                <QuickIcon
                  icon={CirclePlus}
                  label="Story"
                  className="bg-gold text-gold-foreground"
                />
              </Link>
            </div>
          </section>

          <div className="grid gap-5 md:grid-cols-2">
            <section aria-label="Reprendre mes créations" className={panel}>
              <SectionTitle
                icon={History}
                action={
                  <Link to="/creer" search={{ vue: "projets" }} className={seeAll}>
                    Voir tout <ArrowRight className="size-3.5" />
                  </Link>
                }
              >
                Reprendre mes créations
              </SectionTitle>
              <RecentProjects
                rows={projects.rows}
                loading={projects.loading}
                error={projects.error}
              />
            </section>

            <section aria-label="Tendances créatives" className={cn(panel, "min-w-0")}>
              <SectionTitle
                icon={Flame}
                action={
                  <Link to="/modeles" className={seeAll}>
                    Voir tout <ArrowRight className="size-3.5" />
                  </Link>
                }
              >
                Tendances créatives
              </SectionTitle>
              {templates.isPending ? (
                <p className="text-sm text-muted-foreground">Chargement…</p>
              ) : templates.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  Les modèles n'ont pas pu être chargés.
                </p>
              ) : trends.items.length ? (
                <>
                  <p className="mb-2 text-xs text-muted-foreground">{trends.caption}</p>
                  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                    {trends.items.map((template) => (
                      <TemplateTile key={template.id} template={template} size="sm" />
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Aucun modèle publié pour le moment.</p>
              )}
            </section>
          </div>

          <section aria-label="Autres outils" className="grid grid-cols-2 gap-3">
            <Link
              to="/assistant"
              className={cn(panel, "flex min-h-14 min-w-0 items-center gap-3 py-3")}
            >
              <Bot className="size-6 shrink-0 text-accent" />
              <span className="min-w-0 truncate text-sm font-semibold">Assistant IA</span>
            </Link>
            <Link
              to="/creer/video"
              search={{ audio: true }}
              className={cn(panel, "flex min-h-14 min-w-0 items-center gap-3 py-3")}
            >
              <Music className="size-6 shrink-0 text-accent" />
              <span className="min-w-0 truncate text-sm font-semibold">Importer un son</span>
            </Link>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
