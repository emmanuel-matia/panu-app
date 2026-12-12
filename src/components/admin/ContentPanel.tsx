import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, Film, Heart, Loader2, MessageCircle, RotateCcw, Share2, Trash2, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/EmptyState";
import { supabase } from "@/integrations/supabase/client";
import { auditLabel, type AdminPermission } from "@/lib/admin-rules";
import { ADMIN_POSTS_PAGE, listAdminPosts, removePostAsStaff, type AdminPost } from "@/lib/admin.functions";

const card = "rounded-2xl border border-border bg-surface p-4";
const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-surface-foreground hover:bg-muted disabled:opacity-50";
const field = "h-10 rounded-full border border-border bg-surface px-3 text-sm text-foreground";
const nf = new Intl.NumberFormat("fr-FR");
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const KIND: Record<string, string> = { video: "Vidéo", image: "Photo", audio: "Audio", text: "Texte" };

function Loading() {
  return <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
}

/** Motif obligatoire avant une sanction : rien n'est envoyé tant qu'il est vide. */
export function ReasonForm({ title, confirm, danger, busy, onCancel, onSubmit }: { title: string; confirm: string; danger?: boolean; busy: boolean; onCancel: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(!danger);
  return (
    <form className="mt-3 space-y-2 rounded-xl border border-border bg-muted p-3" onSubmit={(e) => { e.preventDefault(); if (reason.trim() && sure) onSubmit(reason.trim()); }}>
      <label className="block text-xs font-semibold text-foreground">{title}
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} required placeholder="Motif (obligatoire, conservé dans le journal)" className="mt-1 w-full rounded-lg border border-border bg-surface p-2 text-sm font-normal text-foreground" />
      </label>
      {danger ? <label className="flex items-start gap-2 text-xs text-foreground"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5" />Je confirme la suppression définitive : le fichier est effacé et ne pourra pas être restauré.</label> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !reason.trim() || !sure} className={`${btn} ${danger ? "border-destructive text-destructive" : "border-primary text-primary"}`}>{confirm}</button>
        <button type="button" onClick={onCancel} className={btn}>Annuler</button>
      </div>
    </form>
  );
}

function Count({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return <span className="inline-flex items-center gap-1" title={label}>{icon}<span className="sr-only">{label} :</span>{nf.format(value)}</span>;
}

function PostRow({ post, can }: { post: AdminPost; can: (p: AdminPermission) => boolean }) {
  const queryClient = useQueryClient();
  const remove = useServerFn(removePostAsStaff);
  const [open, setOpen] = useState<"preview" | "hide" | "delete" | null>(null);
  const done = async (message: string) => { toast.success(message); setOpen(null); await queryClient.invalidateQueries({ queryKey: ["admin"] }); };
  const hide = useMutation({
    mutationFn: async (v: { hidden: boolean; reason?: string }) => {
      const { error } = await supabase.rpc("admin_set_post_hidden", { _post_id: post.id, _hidden: v.hidden, ...(v.reason ? { _reason: v.reason } : {}) });
      if (error) throw error;
    },
    onSuccess: (_d, v) => done(v.hidden ? "Publication masquée" : "Publication restaurée"),
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (reason: string) => remove({ data: { postId: post.id, reason } }),
    onSuccess: () => done("Publication supprimée définitivement"),
    onError: (e: Error) => toast.error(e.message),
  });
  const thumb = post.coverUrl ?? (post.kind === "image" ? post.mediaUrl : null);

  return (
    <li className="p-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
          {thumb ? <img src={thumb} alt="" loading="lazy" className="size-full object-cover" /> : <Film aria-hidden className="size-5" />}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 truncate text-sm font-semibold text-foreground">{post.title || post.caption || "Sans titre"}</p>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold ${post.hiddenAt ? "bg-muted text-muted-foreground" : "bg-success/15 text-foreground"}`}>{post.hiddenAt ? "Masquée" : "Publiée"}</span>
            {post.reports > 0 ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[0.6875rem] font-semibold text-destructive"><TriangleAlert aria-hidden className="size-3" />{post.reports} signalement(s)</span> : null}
          </div>
          <p className="truncate text-xs text-muted-foreground">{KIND[post.kind] ?? post.kind} · {post.authorName} @{post.authorUsername}{post.authorCountry ? ` · ${post.authorCountry}` : ""} · {when(post.createdAt)}</p>
          <p className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <Count icon={<Eye aria-hidden className="size-3.5" />} value={post.views} label="Vues" />
            <Count icon={<Heart aria-hidden className="size-3.5" />} value={post.likes} label="J'aime" />
            <Count icon={<MessageCircle aria-hidden className="size-3.5" />} value={post.comments} label="Commentaires" />
            <Count icon={<Share2 aria-hidden className="size-3.5" />} value={post.shares} label="Partages" />
          </p>
          {post.hiddenAt ? <p className="mt-1 text-xs text-muted-foreground">Masquée le {when(post.hiddenAt)} — {post.hiddenReason}</p> : null}
          <p className="mt-0.5 truncate text-[0.6875rem] text-muted-foreground">Identifiant : {post.id}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={btn} aria-expanded={open === "preview"} onClick={() => setOpen(open === "preview" ? null : "preview")}><Eye aria-hidden className="size-3.5" />Voir</button>
        {can("content_hide") ? (post.hiddenAt
          ? <button type="button" className={btn} disabled={hide.isPending} onClick={() => hide.mutate({ hidden: false })}><RotateCcw aria-hidden className="size-3.5" />Restaurer</button>
          : <button type="button" className={btn} onClick={() => setOpen(open === "hide" ? null : "hide")}><EyeOff aria-hidden className="size-3.5" />Masquer</button>) : null}
        {can("content_delete") ? <button type="button" className={`${btn} text-destructive`} onClick={() => setOpen(open === "delete" ? null : "delete")}><Trash2 aria-hidden className="size-3.5" />Supprimer</button> : null}
      </div>
      {open === "preview" ? (
        <div className="mt-3 overflow-hidden rounded-xl bg-media-backdrop">
          {post.kind === "video" && post.mediaUrl ? <video src={post.mediaUrl} poster={post.coverUrl ?? undefined} controls playsInline preload="metadata" className="mx-auto max-h-[70vh] w-full" />
            : post.kind === "image" && post.mediaUrl ? <img src={post.mediaUrl} alt={post.title} className="mx-auto max-h-[70vh] object-contain" />
            : post.kind === "audio" && post.mediaUrl ? <audio src={post.mediaUrl} controls className="w-full p-3" />
            : <p className="bg-surface p-3 text-sm whitespace-pre-wrap text-foreground">{post.caption || post.title || "Aucun contenu à afficher."}</p>}
          {post.kind !== "text" && post.caption ? <p className="bg-surface p-3 text-sm whitespace-pre-wrap text-foreground">{post.caption}</p> : null}
        </div>
      ) : null}
      {open === "hide" ? <ReasonForm title="Masquer temporairement cette publication" confirm="Masquer" busy={hide.isPending} onCancel={() => setOpen(null)} onSubmit={(reason) => hide.mutate({ hidden: true, reason })} /> : null}
      {open === "delete" ? <ReasonForm danger title="Supprimer définitivement cette publication" confirm="Supprimer définitivement" busy={del.isPending} onCancel={() => setOpen(null)} onSubmit={(reason) => del.mutate(reason)} /> : null}
    </li>
  );
}

type Filters = { q: string; kind: "" | "video" | "image" | "audio" | "text"; status: "all" | "published" | "hidden" | "reported"; sort: "recent" | "oldest" | "views" | "popular"; from: string; to: string };
const START: Filters = { q: "", kind: "video", status: "all", sort: "recent", from: "", to: "" };

/** Toutes les vidéos et publications de PANU : recherche, filtres, aperçu, masquage, suppression. */
export function ContentPanel({ permissions }: { permissions: readonly AdminPermission[] }) {
  const fetchPosts = useServerFn(listAdminPosts);
  const [draft, setDraft] = useState(START.q);
  const [f, setF] = useState<Filters>(START);
  const [page, setPage] = useState(0);
  const set = (patch: Partial<Filters>) => { setF((prev) => ({ ...prev, ...patch })); setPage(0); };
  const q = useQuery({
    queryKey: ["admin", "posts", f, page],
    placeholderData: keepPreviousData,
    queryFn: () => fetchPosts({ data: {
      status: f.status, sort: f.sort, offset: page * ADMIN_POSTS_PAGE,
      ...(f.q ? { q: f.q } : {}), ...(f.kind ? { kind: f.kind } : {}), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}),
    } }),
  });
  const total = q.data?.total ?? 0;
  const pages = Math.max(Math.ceil(total / ADMIN_POSTS_PAGE), 1);
  const can = (p: AdminPermission) => permissions.includes(p);

  return (
    <div className="space-y-3">
      <div className={`${card} space-y-2`}>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); set({ q: draft.trim() }); }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} type="search" aria-label="Rechercher une publication" placeholder="Titre, identifiant ou nom d'utilisateur" className={`${field} min-w-0 flex-1 px-4`} />
          <button type="submit" className={btn}>Chercher</button>
        </form>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Type de contenu" value={f.kind} onChange={(e) => set({ kind: e.target.value as Filters["kind"] })} className={field}>
            <option value="video">Vidéos</option><option value="image">Photos</option><option value="audio">Audios</option><option value="text">Textes</option><option value="">Tous les contenus</option>
          </select>
          <select aria-label="Statut" value={f.status} onChange={(e) => set({ status: e.target.value as Filters["status"] })} className={field}>
            <option value="all">Tous les statuts</option><option value="published">Publiées</option><option value="hidden">Masquées</option><option value="reported">Signalées</option>
          </select>
          <select aria-label="Tri" value={f.sort} onChange={(e) => set({ sort: e.target.value as Filters["sort"] })} className={field}>
            <option value="recent">Plus récentes</option><option value="oldest">Plus anciennes</option><option value="views">Plus vues</option><option value="popular">Plus populaires</option>
          </select>
          <label className="flex items-center gap-1 text-xs text-muted-foreground">Du <input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} className={field} /></label>
          <label className="flex items-center gap-1 text-xs text-muted-foreground">au <input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} className={field} /></label>
        </div>
      </div>
      {q.isPending ? <Loading /> : q.isError ? <p role="alert" className="p-4 text-sm text-destructive">{q.error.message}</p> : (q.data?.posts ?? []).length === 0 ? (
        <EmptyState icon={Film} title="Aucune publication" description="Aucun contenu ne correspond à cette recherche." />
      ) : (
        <>
          <p className="text-xs text-muted-foreground" aria-live="polite">{nf.format(total)} résultat(s) · page {page + 1} sur {pages}</p>
          <ul aria-label="Publications" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {(q.data?.posts ?? []).map((p) => <PostRow key={p.id} post={p} can={can} />)}
          </ul>
          <div className="flex justify-between">
            <button type="button" className={btn} disabled={page === 0} onClick={() => setPage(page - 1)}>← Précédent</button>
            <button type="button" className={btn} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Suivant →</button>
          </div>
        </>
      )}
    </div>
  );
}

type CommentRow = { id: string; body: string; created_at: string; author_username: string; author_name: string; post_id: string; post_title: string; post_author: string };

export function CommentsPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [term, setTerm] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin", "comments", term],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_comments", { ...(term ? { _q: term } : {}), _limit: 50, _offset: 0 });
      if (error) throw error;
      return (data ?? []) as CommentRow[];
    },
  });
  const del = useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("admin_remove_comment", { _id: v.id, _reason: v.reason });
      if (error) throw error;
    },
    onSuccess: async () => { toast.success("Commentaire supprimé"); setTarget(null); await queryClient.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(draft.trim()); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} type="search" aria-label="Rechercher un commentaire" placeholder="Texte du commentaire ou nom d'utilisateur" className={`${field} min-w-0 flex-1 px-4`} />
        <button type="submit" className={btn}>Chercher</button>
      </form>
      {q.isPending ? <Loading /> : q.isError ? <p role="alert" className="p-4 text-sm text-destructive">{q.error.message}</p> : (q.data ?? []).length === 0 ? (
        <EmptyState icon={MessageCircle} title="Aucun commentaire" description="Aucun commentaire ne correspond à cette recherche." />
      ) : (
        <ul aria-label="Commentaires" className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {(q.data ?? []).map((c) => (
            <li key={c.id} className="p-3">
              <p className="text-sm whitespace-pre-wrap text-foreground">{c.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{c.author_name} @{c.author_username} · {when(c.created_at)} · sur « {c.post_title || "Sans titre"} » de @{c.post_author}</p>
              <button type="button" className={`${btn} mt-2 text-destructive`} onClick={() => setTarget(target === c.id ? null : c.id)}><Trash2 aria-hidden className="size-3.5" />Supprimer</button>
              {target === c.id ? <ReasonForm danger title="Supprimer ce commentaire" confirm="Supprimer définitivement" busy={del.isPending} onCancel={() => setTarget(null)} onSubmit={(reason) => del.mutate({ id: c.id, reason })} /> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type HistoryRow = { id: string; action: string; actor_username: string | null; target_username: string | null; details: { title?: string; kind?: string; reason?: string; excerpt?: string } | null; created_at: string };

/** Historique des suppressions et masquages, avec leur justification. */
export function ContentHistoryPanel() {
  const q = useQuery({
    queryKey: ["admin", "content-history"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_content_history", { _limit: 100 });
      if (error) throw error;
      return (data ?? []) as unknown as HistoryRow[];
    },
  });
  if (q.isPending) return <Loading />;
  if (q.isError) return <p role="alert" className="p-4 text-sm text-destructive">{q.error.message}</p>;
  if ((q.data ?? []).length === 0) return <EmptyState icon={Trash2} title="Aucune suppression" description="Chaque masquage, restauration ou suppression apparaîtra ici avec son motif." />;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Un contenu masqué peut être restauré depuis « Vidéos et publications » (statut Masquées). Une suppression définitive efface le fichier : seule sa trace reste ici.</p>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {(q.data ?? []).map((h) => (
          <li key={h.id} className="p-3">
            <p className="text-sm font-semibold text-foreground">{auditLabel(h.action)}{h.details?.kind ? ` · ${KIND[h.details.kind] ?? h.details.kind}` : ""}</p>
            <p className="truncate text-sm text-foreground">{h.details?.title || h.details?.excerpt || "Sans titre"}</p>
            <p className="text-xs text-muted-foreground">Motif : {h.details?.reason || "non indiqué"}</p>
            <p className="text-xs text-muted-foreground">par @{h.actor_username ?? "?"}{h.target_username ? ` · auteur @${h.target_username}` : ""} · {when(h.created_at)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
