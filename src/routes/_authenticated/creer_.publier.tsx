import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save, X } from "lucide-react";

import { fetchGroup } from "@/lib/groups.functions";

import { PublishHub } from "@/components/create/PublishHub";
import { parsePublishMode, PUBLISH_MODES, type PublishMode } from "@/lib/publish-rules";

export const Route = createFileRoute("/_authenticated/creer_/publier")({
  validateSearch: (search: Record<string, unknown>): { mode?: PublishMode; draft?: string; groupe?: string } => ({
    ...((PUBLISH_MODES as readonly unknown[]).includes(search["mode"]) ? { mode: search["mode"] as PublishMode } : {}),
    ...(typeof search["draft"] === "string" ? { draft: search["draft"] } : {}),
    ...(typeof search["groupe"] === "string" && /^[0-9a-f-]{36}$/i.test(search["groupe"]) ? { groupe: search["groupe"] } : {}),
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
  const { mode, draft, groupe } = Route.useSearch();
  const loadGroup = useServerFn(fetchGroup);
  const group = useQuery({ queryKey: ["group", groupe, "publish"], enabled: Boolean(groupe), queryFn: () => loadGroup({ data: { id: groupe ?? "" } }) });
  // On ne publie dans un groupe que si l'on en est membre et qu'il est actif ; la base le revérifie.
  const target = group.data && group.data.myRole && !group.data.disabled ? { id: group.data.id, name: group.data.name } : undefined;
  const navigate = Route.useNavigate();
  const current = parsePublishMode(mode);
  return (
    <div className="welcome-night min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-2 py-1.5 backdrop-blur-md">
        <div className="mx-auto grid w-full max-w-2xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
          {groupe ? <Link to="/communautes/$groupId" params={{ groupId: groupe }} aria-label="Fermer" className={iconButton}><X className="size-6" /></Link>
            : <Link to="/" aria-label="Fermer" className={iconButton}><X className="size-6" /></Link>}
          <h1 className="truncate text-center text-lg font-bold">Créer une publication</h1>
          <Link to="/creer" search={{ vue: "projets" }} className="flex h-11 items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-electric"><Save className="size-5" /> Brouillons</Link>
        </div>
      </header>
      <main>
        {groupe && group.isPending ? <p role="status" className="py-16 text-center text-sm text-muted-foreground">Chargement du groupe…</p>
        : groupe && !target ? <p role="alert" className="px-6 py-16 text-center text-sm text-muted-foreground">Vous ne pouvez pas publier dans ce groupe : rejoignez-le d'abord, ou vérifiez qu'il est toujours actif.</p> : (
        <ClientOnly fallback={null}>
          <PublishHub
            key={`${draft ?? "new"}:${target?.id ?? ""}`}
            {...(target ? { group: target } : {})}
            mode={current}
            {...(draft ? { draftId: draft } : {})}
            onMode={(next) => void navigate({ to: ".", search: (prev) => ({ ...prev, mode: next }), replace: true })}
          />
        </ClientOnly>)}
      </main>
    </div>
  );
}
