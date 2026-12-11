import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { getCreatorContents } from "@/lib/creator.functions";
import { BOOST_RULE, CONTENT_KINDS, CONTENT_STATE_TEXT, contentState, contentTitle, progressToward, type ContentKind, type ContentState } from "@/lib/creator-rules";

const nf = (n: number) => n.toLocaleString("fr-FR");
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const STATE_CLASS: Record<ContentState, string> = {
  boosted: "border-border text-muted-foreground",
  validable: "border-transparent bg-gold text-gold-foreground",
  reached: "border-gold/60 text-gold",
  progress: "border-border text-muted-foreground",
};
const EMPTY: Record<ContentKind, string> = { post: "Aucune publication pour l’instant.", video: "Aucune vidéo pour l’instant.", story: "Aucune story pour l’instant." };

/** Mes contenus: each content with its real views and its state. Nothing is marked boosted until a boost really exists. */
export function MyContents() {
  const { user } = useAuth();
  const fetch = useServerFn(getCreatorContents);
  const [kind, setKind] = useState<ContentKind>("post");
  const q = useQuery({ queryKey: ["creator-contents", user?.id, kind], enabled: Boolean(user), queryFn: () => fetch({ data: { kind } }) });
  const d = q.data;
  const counts = d ? d.items.reduce<Record<ContentState, number>>((acc, c) => { acc[contentState(c, d.required, d.eligible)] += 1; return acc; }, { boosted: 0, validable: 0, reached: 0, progress: 0 }) : null;
  return <div className="space-y-4">
    <div role="tablist" aria-label="Type de contenu" className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
      {CONTENT_KINDS.map((k) => <button key={k.value} type="button" role="tab" aria-selected={kind === k.value} onClick={() => setKind(k.value)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium ${kind === k.value ? "border-transparent bg-brand text-primary-foreground" : "border-border text-muted-foreground"}`}>{k.label}</button>)}
    </div>
    {q.isPending ? <p className="text-sm text-muted-foreground">Chargement de vos contenus…</p> : q.isError || !d || !counts ? <p role="alert" className="text-sm text-destructive">Vos contenus ne peuvent pas être chargés pour l’instant.</p> : <>
      <section aria-label="Résumé" className="rounded-2xl border border-border bg-surface p-4">
        <p className="text-sm text-foreground">{nf(d.total)} {d.total > 1 ? "contenus" : "contenu"} · seuil {nf(d.required)} vues réelles</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Validables</dt><dd className="text-lg font-semibold text-foreground">{nf(counts.validable)}</dd></div>
          <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Seuil atteint</dt><dd className="text-lg font-semibold text-foreground">{nf(counts.reached)}</dd></div>
          <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Sous le seuil</dt><dd className="text-lg font-semibold text-foreground">{nf(counts.progress)}</dd></div>
          <div className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">Boostés · non rémunérés</dt><dd className="text-lg font-semibold text-foreground">{nf(counts.boosted)}</dd></div>
        </dl>
        {!d.eligible ? <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Les conditions de votre compte ne sont pas toutes remplies : un contenu au seuil reste « Seuil atteint ». <Link to="/espace-createur" className="font-medium text-accent underline">Voir mes conditions</Link></p> : null}
        {d.total > d.items.length ? <p className="mt-2 text-xs text-muted-foreground">Les {nf(d.items.length)} contenus les plus récents sont affichés.</p> : null}
      </section>
      {d.items.length === 0 ? <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-muted-foreground">{EMPTY[kind]}</p> : <ul aria-label="Mes contenus" className="divide-y divide-border rounded-2xl border border-border bg-surface px-4">
        {d.items.map((c) => {
          const state = contentState(c, d.required, d.eligible);
          const text = CONTENT_STATE_TEXT[state];
          const p = progressToward(c.views, d.required);
          const title = contentTitle(c, kind);
          const expired = c.expires_at !== null && new Date(c.expires_at).getTime() <= Date.now();
          return <li key={c.id} className="space-y-1.5 py-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <span className="min-w-0">
                {kind === "story" ? (expired ? <span className="block truncate text-sm font-medium text-foreground">{title}</span> : <Link to="/story/$storyId" params={{ storyId: c.id }} className="block truncate text-sm font-medium text-foreground underline">{title}</Link>) : <Link to="/p/$postId" params={{ postId: c.id }} className="block truncate text-sm font-medium text-foreground underline">{title}</Link>}
                <span className="block text-xs text-muted-foreground">{day(c.created_at)}{expired ? " · story expirée" : ""}</span>
              </span>
              <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${STATE_CLASS[state]}`}>{text.label}</span>
            </div>
            <div role="progressbar" aria-label={`${title} : vues réelles`} aria-valuemin={0} aria-valuemax={d.required} aria-valuenow={Math.min(c.views, d.required)} aria-valuetext={`${nf(c.views)} sur ${nf(d.required)} vues`} className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-linear-to-r from-indigo-500 to-blue-400" style={{ width: `${p.percent}%` }} /></div>
            <p className="text-xs text-muted-foreground">{nf(c.views)} / {nf(d.required)} vues réelles{state === "progress" ? ` · encore ${nf(p.remaining)}` : ` · ${text.detail}`}</p>
          </li>;
        })}
      </ul>}
      <p className="text-xs leading-relaxed text-muted-foreground">{BOOST_RULE} Le Booster n’est pas encore ouvert sur PANU : aucun contenu n’est boosté pour l’instant. « Validable » signifie que le contenu remplit les règles ; la rémunération des vues n’est pas encore ouverte et aucun montant n’est calculé.</p>
    </>}
  </div>;
}
