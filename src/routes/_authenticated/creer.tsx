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
      <span className={cn("flex size-9 items-center justify-center rounded-xl", className)}>
        <Icon className="size-5" strokeWidth={1.9} />
      </span>
      <span className="whitespace-nowrap text-[0.6875rem] font-semibold text-foreground">{label}</span>
    </>
  );
}

const quick = "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-center";
const panel = "rounded-xl border border-border bg-surface p-3";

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
    <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-[0.8125rem] leading-tight font-bold">
        <Icon className="size-4 shrink-0 text-accent" />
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
        <div className="mx-auto w-full max-w-3xl space-y-3 px-3 py-3 sm:px-4 sm:py-4">
          <header>
            <h1 className="text-xl leading-tight font-extrabold">
              Centre de <span className="text-brand">création</span>
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Créez. Montez. Transformez. Partagez.
            </p>
          </header>

          <section aria-label="Espaces de création" className={cn(panel, "overflow-x-auto")}>
            <div className="grid min-w-[340px] grid-cols-5 gap-1">
              <Link to="/creer/montage" aria-label="Studio de montage" className={quick}>
                <QuickIcon icon={Clapperboard} label="Montage" className="bg-primary text-primary-foreground" />
              </Link>
              <Link to="/creer/camera" aria-label="Caméra PANU" className={quick}>
                <QuickIcon icon={Camera} label="Caméra" className="bg-electric text-electric-foreground" />
              </Link>
              <Link to="/creer/video" search={{ mode: "ai" }} aria-label="Studio IA" className={quick}>
                <QuickIcon icon={Sparkles} label="Studio IA" className="bg-accent text-accent-foreground" />
              </Link>
              <Link to="/modeles" aria-label="Marketplace Créateurs" className={quick}>
                <QuickIcon icon={Store} label="Marketplace" className="bg-gold text-gold-foreground" />
              </Link>
              <Link to="/creer" search={{ vue: "projets" }} aria-label="Mes projets" className={cn(quick, "relative")}>
                <QuickIcon icon={FolderOpen} label="Mes projets" className="bg-primary text-primary-foreground" />
                {projects.rows.length > 0 && (
                  <span aria-label={`${projects.rows.length} en cours`} className="absolute top-0 right-1 rounded-full bg-surface px-1 text-[0.5625rem] font-semibold text-muted-foreground">
                    {projects.rows.length}
                  </span>
                )}
              </Link>
            </div>
          </section>

          <section aria-label="Publier un contenu rapidement" className={panel}>
            <SectionTitle icon={Rocket}>Publier rapidement</SectionTitle>
            <div className="grid grid-cols-4 gap-1">
              <Link to="/creer/publier" search={{ mode: "video" }} className={quick}>
                <QuickIcon
                  icon={Video}
                  label="Vidéo / Reel"
                  className="bg-primary text-primary-foreground"
                />
              </Link>
              <Link to="/creer/publier" search={{ mode: "photo" }} className={quick}>
                <QuickIcon
                  icon={ImageIcon}
                  label="Photos"
                  className="bg-electric text-electric-foreground"
                />
              </Link>
              <Link to="/creer/publier" search={{ mode: "texte" }} className={quick}>
                <QuickIcon icon={Type} label="Texte" className="bg-accent text-accent-foreground" />
              </Link>
              <Link to="/creer/publier" search={{ mode: "story" }} className={quick}>
                <QuickIcon
                  icon={CirclePlus}
                  label="Story"
                  className="bg-gold text-gold-foreground"
                />
              </Link>
            </div>
          </section>

          <div className="grid items-start gap-3 md:grid-cols-2">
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
                  <div className="flex snap-x gap-2 overflow-x-auto pb-1">
                    {trends.items.map((template) => (
                      <TemplateTile key={template.id} template={template} size="compact" />
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Aucun modèle publié pour le moment.</p>
              )}
            </section>
          </div>

          <section aria-label="Autres outils" className="grid grid-cols-2 gap-2">
            <Link
              to="/assistant"
              className={cn(panel, "flex min-h-11 min-w-0 items-center gap-2 px-2.5 py-2")}
            >
              <Bot className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 text-xs leading-tight font-semibold">Assistant IA</span>
            </Link>
            <Link
              to="/creer/son"
              className={cn(panel, "flex min-h-11 min-w-0 items-center gap-2 px-2.5 py-2")}
            >
              <Music className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 text-xs leading-tight font-semibold">Importer une musique</span>
            </Link>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
