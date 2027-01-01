import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Save, X } from "lucide-react";

import { PublishHub } from "@/components/create/PublishHub";
import { parsePublishMode, PUBLISH_MODES, type PublishMode } from "@/lib/publish-rules";

export const Route = createFileRoute("/_authenticated/creer_/publier")({
  validateSearch: (search: Record<string, unknown>): { mode?: PublishMode; draft?: string } => ({
    ...((PUBLISH_MODES as readonly unknown[]).includes(search["mode"]) ? { mode: search["mode"] as PublishMode } : {}),
    ...(typeof search["draft"] === "string" ? { draft: search["draft"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Créer une publication — PANU" },
      { name: "description", content: "Publiez un texte, des photos, une vidéo, une story, un vocal ou une musique sur PANU depuis un seul écran." },
      { property: "og:title", content: "Créer une publication — PANU" },
      { property: "og:description", content: "Texte, photos, vidéo, story, vocal ou musique : publiez sur PANU depuis un seul écran." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PublishPage,
});

const iconButton = "flex size-11 items-center justify-center rounded-full text-foreground";

function PublishPage() {
  const { mode, draft } = Route.useSearch();
  const navigate = Route.useNavigate();
  const current = parsePublishMode(mode);
  return (
    <div className="welcome-night min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-2 py-1.5 backdrop-blur-md">
        <div className="mx-auto grid w-full max-w-2xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
          <Link to="/" aria-label="Fermer" className={iconButton}><X className="size-6" /></Link>
          <h1 className="truncate text-center text-lg font-bold">Créer une publication</h1>
          <Link to="/creer" search={{ vue: "projets" }} className="flex h-11 items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-electric"><Save className="size-5" /> Brouillons</Link>
        </div>
      </header>
      <main>
        <ClientOnly fallback={null}>
          <PublishHub
            key={draft ?? "new"}
            mode={current}
            {...(draft ? { draftId: draft } : {})}
            onMode={(next) => void navigate({ to: ".", search: (prev) => ({ ...prev, mode: next }), replace: true })}
          />
        </ClientOnly>
      </main>
    </div>
  );
}
