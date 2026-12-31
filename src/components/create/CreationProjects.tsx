import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, FolderOpen, Image as ImageIcon, Play, Plus, Trash2 } from "lucide-react";

import { ActionButton } from "@/components/common/ActionButton";
import { useAuth } from "@/hooks/useAuth";
import { deleteDraft, listDrafts, type CreationDraft } from "@/lib/create-drafts";
import { cn } from "@/lib/utils";

/** Projets de création : brouillons réels gardés sur cet appareil pour le compte connecté. */
export function useCreationProjects() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [rows, setRows] = useState<CreationDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void listDrafts(userId)
      .then((list) => alive && setRows(list.filter((row) => row.kind !== "modele" && row.kind !== "son")))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Projets indisponibles."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [userId]);

  const remove = useCallback(
    (id: string) => {
      if (!userId) return;
      void deleteDraft(userId, id)
        .then(() => setRows((list) => list.filter((row) => row.id !== id)))
        .catch((e: unknown) => setError(e instanceof Error ? e.message : "Suppression impossible."));
    },
    [userId],
  );

  return { rows, error, loading, remove };
}

export function projectKindLabel(kind: CreationDraft["kind"]): string {
  return kind === "montage" ? "Montage à reprendre" : kind === "video" ? "Vidéo à publier" : kind === "photos" ? "Photos" : "Texte";
}

function projectTitle(draft: CreationDraft): string {
  return draft.title.trim() || (draft.kind === "montage" ? "Montage sans titre" : draft.kind === "video" ? "Vidéo sans titre" : "Publication sans titre");
}

function projectDate(updatedAt: number): string {
  return new Date(updatedAt).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Miniature tirée du vrai fichier du projet ; un projet texte montre le début de son texte. */
function ProjectThumb({ draft, className }: { draft: CreationDraft; className?: string }) {
  const file = draft.files[0];
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);

  const box = cn("relative overflow-hidden rounded-xl border border-border bg-muted", className);
  if (file && url && file.type.startsWith("video/")) {
    return (
      <div className={box}>
        <video src={`${url}#t=0.1`} muted playsInline preload="metadata" className="absolute inset-0 size-full object-cover" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-8 items-center justify-center rounded-full bg-background/70 text-foreground">
            <Play className="size-4" fill="currentColor" />
          </span>
        </span>
      </div>
    );
  }
  if (file && url && file.type.startsWith("image/")) {
    return (
      <div className={box}>
        <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
      </div>
    );
  }
  const Icon = draft.kind === "texte" ? FileText : draft.kind === "photos" ? ImageIcon : Play;
  return (
    <div className={cn(box, "flex items-center justify-center p-2")}>
      {draft.kind === "texte" && draft.text.trim() ? (
        <p className="line-clamp-4 text-[0.6875rem] leading-snug text-muted-foreground">{draft.text}</p>
      ) : (
        <Icon className="size-6 text-muted-foreground" strokeWidth={1.5} />
      )}
    </div>
  );
}

function ProjectLink({ draft, className, children }: { draft: CreationDraft; className?: string; children: React.ReactNode }) {
  if (draft.kind === "montage") {
    return (
      <Link to="/creer/montage" search={{ projet: draft.id }} className={className}>
        {children}
      </Link>
    );
  }
  return draft.kind === "video" ? (
    <Link to="/creer/apercu" search={{ draft: draft.id }} className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/creer/publier" search={{ mode: draft.kind === "texte" ? "texte" : "photo", draft: draft.id }} className={className}>
      {children}
    </Link>
  );
}

/** « Reprendre mes créations » : les projets les plus récents, avec leur miniature. */
export function RecentProjects({ rows, loading, error }: { rows: CreationDraft[]; loading: boolean; error: string | null }) {
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (!rows.length) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-2.5 py-1">
        <FolderOpen className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">Aucun projet en cours</p>
        <Link to="/creer/montage" className="flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs font-semibold text-accent">
          Commencer
        </Link>
      </div>
    );
  }
  return (
    <ul className="flex gap-2 overflow-x-auto pb-1">
      {rows.slice(0, 3).map((draft) => (
        <li key={draft.id} className="w-52 min-w-0 shrink-0">
          <ProjectLink draft={draft} className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-2">
            <ProjectThumb draft={draft} className="size-11 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-foreground">{projectTitle(draft)}</span>
              <span className="block truncate text-[0.6875rem] text-muted-foreground">{projectKindLabel(draft.kind)}</span>
            </span>
          </ProjectLink>
        </li>
      ))}
    </ul>
  );
}

const isMontage = (kind: CreationDraft["kind"]) => kind === "video" || kind === "montage";

const FILTERS = [
  { id: "tous", label: "Tous" },
  { id: "montages", label: "Montages" },
  { id: "publications", label: "Publications" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

/** « Mes projets » : tous les brouillons et montages en cours, à reprendre ou supprimer. */
export function ProjectsList({
  rows,
  loading,
  error,
  onRemove,
}: {
  rows: CreationDraft[];
  loading: boolean;
  error: string | null;
  onRemove: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>("tous");
  const shown = rows.filter((row) => (filter === "tous" ? true : filter === "montages" ? isMontage(row.kind) : !isMontage(row.kind)));
  return (
    <section aria-label="Mes projets" className="space-y-4">
      <div role="tablist" aria-label="Type de projet" className="flex gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={cn(
              "min-h-10 rounded-full px-4 text-sm font-semibold transition-colors",
              filter === item.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Vos projets sont enregistrés sur cet appareil uniquement.</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">{error}</p>
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : !shown.length ? (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          {rows.length ? "Aucun projet de ce type." : "Aucun projet sur cet appareil pour le moment."}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((draft) => (
            <li key={draft.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3">
              <ProjectLink draft={draft} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
                <ProjectThumb draft={draft} className="size-16" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-foreground">{projectTitle(draft)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {projectKindLabel(draft.kind)} · {projectDate(draft.updatedAt)}
                  </span>
                </span>
              </ProjectLink>
              <ActionButton variant="ghost" aria-label={`Supprimer le projet ${projectTitle(draft)}`} onClick={() => onRemove(draft.id)}>
                <Trash2 className="size-4" />
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
      <Link
        to="/creer/montage"
        className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
      >
        <Plus className="size-5" /> Nouveau projet
      </Link>
    </section>
  );
}
