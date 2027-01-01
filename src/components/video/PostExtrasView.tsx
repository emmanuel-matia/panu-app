import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarClock, Check, EyeOff, FileText, HelpCircle, Hourglass, Loader2, Tag, Trophy } from "lucide-react";
import { toast } from "sonner";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { contestState, hasVisibleExtras, labelName, pollPercents, timeLeft } from "@/lib/post-extras";
import type { FeedPost } from "@/lib/posts.functions";
import { cn } from "@/lib/utils";

const badge = "inline-flex items-center gap-1 rounded-full bg-primary/20 px-2.5 py-0.5 text-xs font-semibold text-foreground";
const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60";
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Sondage, article, concours, étiquette et réglages d'une publication, affichés sous sa légende. */
export function PostExtrasView({ post }: { post: FeedPost }) {
  const extras = post.extras;
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isOwner = user?.id === post.authorId;
  const [now, setNow] = useState(() => Date.parse(post.createdAt));
  const [busy, setBusy] = useState(false);
  const [vote, setVote] = useState<number | null>(extras?.poll?.myVote ?? null);
  const [counts, setCounts] = useState<number[]>(extras?.poll?.counts ?? []);
  const [joined, setJoined] = useState(extras?.contest?.joined ?? false);
  const [entries, setEntries] = useState(extras?.contest?.entries ?? 0);
  const [article, setArticle] = useState<{ open: boolean; body: string | null; failed: boolean }>({ open: false, body: null, failed: false });

  // L'heure n'est lue qu'après l'affichage, pour que le serveur et le navigateur rendent la même page.
  useEffect(() => { setNow(Date.now()); }, []);
  useEffect(() => { setVote(extras?.poll?.myVote ?? null); setCounts(extras?.poll?.counts ?? []); }, [extras?.poll?.myVote, extras?.poll?.counts]);
  useEffect(() => { setJoined(extras?.contest?.joined ?? false); setEntries(extras?.contest?.entries ?? 0); }, [extras?.contest?.joined, extras?.contest?.entries]);

  if (!hasVisibleExtras(extras)) return null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["posts"] });
  const signedIn = () => { if (user) return true; void navigate({ to: "/connexion" }); return false; };

  async function castVote(option: number) {
    if (!signedIn() || busy || vote === option) return;
    const before = { vote, counts };
    setBusy(true);
    setCounts(counts.map((n, index) => n + (index + 1 === option ? 1 : 0) - (index + 1 === vote ? 1 : 0)));
    setVote(option);
    const { error } = await supabase.rpc("poll_vote", { _post: post.id, _option: option });
    setBusy(false);
    if (error) { setVote(before.vote); setCounts(before.counts); toast.error("Vote non enregistré. Réessayez."); return; }
    void refresh();
  }
  async function join() {
    if (!signedIn() || busy || joined) return;
    setBusy(true);
    const { error } = await supabase.rpc("contest_join", { _post: post.id });
    setBusy(false);
    if (error) { toast.error("Participation non enregistrée. Réessayez."); return; }
    setJoined(true); setEntries((n) => n + 1);
    toast.success("Vous participez au concours.");
    void refresh();
  }
  async function draw() {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("contest_draw", { _post: post.id });
    setBusy(false);
    if (error) { toast.error(entries === 0 ? "Aucun participant à tirer au sort." : "Tirage au sort impossible. Réessayez."); return; }
    toast.success(`Gagnant tiré au sort : @${data}`);
    void refresh();
  }
  async function update(values: { scheduled_for: null } | { expires_at: null }, done: string) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.from("posts").update(values).eq("id", post.id);
    setBusy(false);
    if (error) { toast.error("Modification impossible. Réessayez."); return; }
    toast.success(done);
    void refresh();
  }
  async function openArticle() {
    setArticle((state) => ({ ...state, open: true, failed: false }));
    if (article.body !== null) return;
    const { data, error } = await supabase.rpc("post_article", { _id: post.id });
    setArticle(error || !data ? { open: true, body: null, failed: true } : { open: true, body: data, failed: false });
  }

  const label = labelName(extras.label);
  const poll = extras.poll;
  const contest = extras.contest;
  const total = counts.reduce((sum, n) => sum + n, 0);
  const showResults = vote !== null || isOwner;
  const percents = pollPercents(counts);
  const state = contest ? contestState({ endsAt: contest.endsAt, winner: contest.winner }, now) : null;

  return (
    <div className="pointer-events-auto space-y-2" data-testid="post-extras">
      <p className="flex flex-wrap gap-1.5">
        {label ? <span className={badge}><Tag className="size-3.5" aria-hidden />{label}</span> : null}
        {extras.format === "question" ? <span className={badge}><HelpCircle className="size-3.5" aria-hidden />Question</span> : null}
        {extras.format === "article" ? <span className={badge}><FileText className="size-3.5" aria-hidden />Article</span> : null}
        {extras.scheduledFor ? <span className={cn(badge, "bg-gold text-gold-foreground")}><CalendarClock className="size-3.5" aria-hidden />Programmée · {when(extras.scheduledFor)}</span> : null}
        {extras.expiresAt ? <span className={badge}><Hourglass className="size-3.5" aria-hidden />{extras.scheduledFor ? "Disparaîtra 24 h après" : `Disparaît dans ${timeLeft(extras.expiresAt, now)}`}</span> : null}
        {extras.quiet ? <span className={badge}><EyeOff className="size-3.5" aria-hidden />{isOwner ? "Mode calme : compteurs masqués aux autres" : "Mode calme"}</span> : null}
      </p>

      {extras.format === "question" ? <p className="text-xs text-foreground/85">Répondez dans les commentaires.</p> : null}

      {poll ? (
        <div role="group" aria-label="Sondage" className="space-y-1.5">
          {poll.options.map((option, index) => {
            const mine = vote === index + 1;
            return (
              <button key={option} type="button" disabled={busy || Boolean(extras.scheduledFor)} aria-pressed={mine} onClick={() => void castVote(index + 1)}
                className={cn("relative grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 overflow-hidden rounded-xl border px-3 text-left text-sm font-medium text-foreground", mine ? "border-primary" : "border-border", "bg-background/60")}>
                {showResults ? <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/25" style={{ width: `${percents[index] ?? 0}%` }} /> : null}
                <span className="relative flex min-w-0 items-center gap-1.5">{mine ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}<span className="truncate">{option}</span></span>
                {showResults ? <span className="relative text-xs font-semibold">{percents[index] ?? 0} %</span> : null}
              </button>
            );
          })}
          <p className="flex items-center gap-1 text-xs text-foreground/85"><BarChart3 className="size-3.5" aria-hidden />{total} vote{total > 1 ? "s" : ""}{vote === null && !isOwner ? " · votez pour voir les résultats" : ""}</p>
        </div>
      ) : null}

      {extras.format === "article" ? (
        <>
          <button type="button" onClick={() => void openArticle()} className={action}><FileText className="size-4" />Lire l'article</button>
          <Sheet open={article.open} onOpenChange={(open) => setArticle((current) => ({ ...current, open }))}>
            <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-3xl">
              <SheetHeader><SheetTitle>{post.title}</SheetTitle><SheetDescription>Article de @{post.authorUsername}</SheetDescription></SheetHeader>
              <div className="px-4 pb-8">
                {article.failed ? <p role="alert" className="text-sm text-destructive">Article indisponible pour le moment.</p>
                  : article.body === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement…</p>
                  : <p className="text-[0.9375rem] leading-relaxed break-words whitespace-pre-line text-foreground">{article.body}</p>}
              </div>
            </SheetContent>
          </Sheet>
        </>
      ) : null}

      {contest && state ? (
        <div aria-label="Concours" role="group" className="space-y-2 rounded-xl border border-gold/60 bg-background/60 p-3">
          <p className="flex items-start gap-2 text-sm font-semibold text-foreground"><Trophy className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden /><span className="min-w-0 break-words">À gagner : {contest.prize}</span></p>
          <p className="text-xs text-foreground/85">{state === "open" ? `Jusqu'au ${when(contest.endsAt)}` : "Concours terminé"} · {entries} participant{entries > 1 ? "s" : ""}</p>
          {state === "drawn" && contest.winner ? <p className="text-sm font-semibold text-foreground">Gagnant : <Link to="/@{$username}" params={{ username: contest.winner }} className="underline">@{contest.winner}</Link></p> : null}
          {isOwner ? (
            state === "ended" ? <button type="button" disabled={busy} onClick={() => void draw()} className={action}><Trophy className="size-4" />Tirer au sort le gagnant</button>
              : state === "open" ? <p className="text-xs text-foreground/85">Vous pourrez tirer au sort le gagnant à la fin du concours.</p> : null
          ) : state === "open" && !extras.scheduledFor ? (
            <button type="button" disabled={busy || joined} onClick={() => void join()} className={action}>{joined ? <><Check className="size-4" />Vous participez</> : "Participer"}</button>
          ) : state === "ended" ? <p className="text-xs text-foreground/85">Le gagnant n'a pas encore été tiré au sort.</p> : null}
        </div>
      ) : null}

      {isOwner && extras.scheduledFor ? <button type="button" disabled={busy} onClick={() => void update({ scheduled_for: null }, "Publication mise en ligne.")} className={cn(action, "bg-surface text-foreground")}>Publier maintenant</button> : null}
      {isOwner && extras.expiresAt ? <button type="button" disabled={busy} onClick={() => void update({ expires_at: null }, "Autodestruction annulée : la publication reste en ligne.")} className={cn(action, "ml-2 bg-surface text-foreground")}>Garder la publication</button> : null}
    </div>
  );
}
