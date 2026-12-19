import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Camera, ChevronDown, Settings, X } from "lucide-react";

import { PublishHub } from "@/components/create/PublishHub";
import { AppShell } from "@/components/layout/AppShell";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { parsePublishMode, PUBLISH_MODES, type PublishMode } from "@/lib/publish-rules";

export const Route = createFileRoute("/_authenticated/creer_/publier")({
  validateSearch: (search: Record<string, unknown>): { mode?: PublishMode; draft?: string } => ({
    ...((PUBLISH_MODES as readonly unknown[]).includes(search["mode"]) ? { mode: search["mode"] as PublishMode } : {}),
    ...(typeof search["draft"] === "string" ? { draft: search["draft"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Nouvelle publication — PANU" },
      { name: "description", content: "Publiez une vidéo, une story, une photo, un texte ou un son sur PANU depuis un seul écran." },
      { property: "og:title", content: "Nouvelle publication — PANU" },
      { property: "og:description", content: "Vidéo, story, photo, texte ou musique : publiez sur PANU depuis un seul écran." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PublishPage,
});

const iconButton = "flex size-10 items-center justify-center rounded-full text-foreground";

function PublishPage() {
  const { mode, draft } = Route.useSearch();
  const navigate = Route.useNavigate();
  const current = parsePublishMode(mode);
  return (
    <AppShell
      title="Nouvelle publication"
      header={
        <header className="welcome-night sticky top-0 z-20 border-b border-border bg-background/90 px-2 py-2 backdrop-blur-md">
          <div className="mx-auto grid w-full max-w-2xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
            <Link to="/creer" aria-label="Fermer" className={iconButton}><X className="size-6" /></Link>
            <DropdownMenu>
              <DropdownMenuTrigger className="mx-auto flex min-w-0 max-w-full flex-col items-center leading-tight">
                <h1 className="flex max-w-full items-center gap-1 text-base font-bold"><span className="truncate">Nouvelle publication</span> <ChevronDown className="size-4 shrink-0" /></h1>
                <span className="text-xs text-muted-foreground">Créer</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center">
                <DropdownMenuItem asChild><Link to="/creer/montage">Studio de montage</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer/video" search={{ mode: "ai" }}>Studio IA</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/modeles">Modèles</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/creer" search={{ vue: "projets" }}>Mes projets et brouillons</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="flex">
              <Link to="/parametres/$section" params={{ section: "audience-par-defaut" }} aria-label="Paramètres de publication" className={iconButton}><Settings className="size-5" /></Link>
              <Link to="/creer/camera" aria-label="Ouvrir la caméra" className={iconButton}><Camera className="size-5" /></Link>
            </div>
          </div>
        </header>
      }
    >
      <div className="welcome-night min-h-[calc(100dvh-7.5rem)] w-full">
        <ClientOnly fallback={null}>
          <PublishHub
            key={draft ?? "new"}
            mode={current}
            {...(draft ? { draftId: draft } : {})}
            onMode={(next) => void navigate({ to: ".", search: (prev) => ({ ...prev, mode: next }), replace: true })}
          />
        </ClientOnly>
      </div>
    </AppShell>
  );
}
