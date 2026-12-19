import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, CalendarIcon, Check, Info, Lock, Pencil, Play, ShieldCheck, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { deleteBoostAudience, estimateBoost, saveBoostAudience, startBoost, type getBoost } from "@/lib/boost.functions";
import { BOOST_AGE, BOOST_AUDIENCES, BOOST_EXTERNALS, BOOST_INTERESTS, BOOST_LANGUAGES, BOOST_MAX_COUNTRIES, BOOST_METRIC_LABEL, BOOST_OBJECTIVES, BOOST_PLACEMENTS, boostPlan, boostTarget, cleanAudience, EMPTY_AUDIENCE, objectiveBlocker, placementsFor, plannedImpressions, resolveObjective, toggleItem, type BoostAudience, type BoostPlacement } from "@/lib/boost-rules";
import { formatCoinPrice } from "@/lib/coins-rules";
import { COUNTRIES, countryFlag, findCountry } from "@/lib/countries";
import { cn } from "@/lib/utils";

type BoostData = Awaited<ReturnType<typeof getBoost>>;
type Post = BoostData["posts"][number];
const STEPS = ["Publication", "Objectif", "Bouton d’action", "Audience", "Emplacements", "Budget et durée", "Résultats estimés", "Récapitulatif et paiement"] as const;
const card = "rounded-2xl border border-border bg-surface p-4";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fr = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString("fr-FR");
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function Choice({ checked, disabled, onSelect, title, hint, note }: { checked: boolean; disabled?: boolean; onSelect: () => void; title: string; hint?: string; note?: string | null }) {
  return <button type="button" role="radio" aria-checked={checked} disabled={disabled} onClick={onSelect}
    className={cn("grid w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors", checked ? "border-accent bg-accent/10" : "border-border", disabled ? "opacity-55" : "hover:bg-muted/60")}>
    <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", checked ? "border-accent" : "border-muted-foreground")}>{checked ? <span className="size-2 rounded-full bg-accent" /> : null}</span>
    <span className="min-w-0"><span className="block text-sm font-medium text-foreground">{title}</span>{hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}{note ? <span className="block text-xs text-gold">{note}</span> : null}</span>
  </button>;
}
function Chips<T extends string>({ label, all, value, onChange }: { label: string; all: readonly T[]; value: readonly T[]; onChange: (next: T[]) => void }) {
  return <fieldset className="space-y-2"><legend className="text-xs text-muted-foreground">{label}</legend>
    <div className="flex flex-wrap gap-2">{all.map((item) => { const on = value.includes(item); return <button key={item} type="button" aria-pressed={on} onClick={() => onChange(toggleItem(value, item))}
      className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-accent bg-accent/15 text-foreground" : "border-border text-muted-foreground hover:bg-muted/60")}>{item}</button>; })}</div>
  </fieldset>;
}
function DateField({ label, value, min, onChange }: { label: string; value: string | null; min: Date; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return <div className="grid min-w-0 gap-1.5 text-xs text-muted-foreground"><span>{label}</span>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button variant="outline" aria-label={label} className={cn("w-full min-w-0 justify-start bg-surface font-normal", !value && "text-muted-foreground")}><CalendarIcon />{value ? fr(value) : "Choisir"}</Button></PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" selected={value ? new Date(`${value}T00:00:00`) : undefined} disabled={(d) => d < min} onSelect={(d) => { if (d) { onChange(iso(d)); setOpen(false); } }} className="pointer-events-auto p-3" />
      </PopoverContent>
    </Popover>
  </div>;
}
function PostPreview({ post, creator, cta }: { post: Post; creator: BoostData["creator"]; cta?: string }) {
  return <article className={cn(card, "space-y-3")} aria-label="Aperçu de la publication">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      {creator.avatarUrl ? <img src={creator.avatarUrl} alt="" className="size-10 rounded-full object-cover" /> : <span className="grid size-10 place-items-center rounded-full bg-muted text-sm font-semibold text-foreground">{creator.name.slice(0, 1).toUpperCase()}</span>}
      <div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{creator.name}</p><p className="truncate text-xs text-muted-foreground">@{creator.username} · {new Date(post.date).toLocaleDateString("fr-FR")}{cta ? " · Sponsorisé" : ""}</p></div>
    </div>
    {post.title ? <p className="text-sm font-semibold text-foreground">{post.title}</p> : null}
    {post.caption ? <p className="whitespace-pre-wrap break-words text-sm text-foreground">{post.caption}</p> : null}
    {post.imageUrl ? <div className="relative overflow-hidden rounded-xl bg-muted">
      <img src={post.imageUrl} alt="" className="max-h-80 w-full object-cover" />
      {post.kind === "video" ? <span className="absolute inset-0 grid place-items-center"><span className="grid size-12 place-items-center rounded-full bg-background/70 text-foreground"><Play className="size-5" /></span></span> : null}
      {post.kind === "video" && post.duration ? <span className="absolute bottom-2 right-2 rounded bg-background/80 px-1.5 py-0.5 text-xs text-foreground">{clock(post.duration)}</span> : null}
    </div> : post.kind === "video" || post.kind === "audio" ? <p className="rounded-xl bg-muted px-3 py-6 text-center text-xs text-muted-foreground">{post.kind === "video" ? "Vidéo sans image d’aperçu" : "Son original"}</p> : null}
    {post.links.length ? <ul className="space-y-1">{post.links.map((l) => <li key={l} className="truncate text-xs text-accent">{l}</li>)}</ul> : null}
    {cta ? <div className="grid h-11 place-items-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground">{cta}</div> : null}
  </article>;
}

/** Création d’une campagne en huit étapes. Rien n’est enregistré avant « Payer maintenant » ; la campagne n’est active qu’après la confirmation du paiement. */
export function BoostWizard({ data, initialPost, onClose }: { data: BoostData; initialPost?: string | undefined; onClose: () => void }) {
  const cache = useQueryClient();
  const start = useServerFn(startBoost);
  const estimate = useServerFn(estimateBoost);
  const saveAudience = useServerFn(saveBoostAudience);
  const removeAudience = useServerFn(deleteBoostAudience);
  const limits = data.limits;
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const [step, setStep] = useState(0);
  const [picking, setPicking] = useState(false);
  const [postId, setPostId] = useState(data.posts.some((p) => p.id === initialPost) ? (initialPost ?? "") : (data.posts[0]?.id ?? ""));
  const [objective, setObjective] = useState("auto");
  const [cta, setCta] = useState("");
  const [destination, setDestination] = useState("");
  const [audience, setAudience] = useState<BoostAudience>(EMPTY_AUDIENCE);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [countrySearch, setCountrySearch] = useState("");
  const [city, setCity] = useState("");
  const [audienceName, setAudienceName] = useState("");
  const [placements, setPlacements] = useState<BoostPlacement[] | null>(null);
  const [budgetMode, setBudgetMode] = useState<"daily" | "total">("daily");
  const [budget, setBudget] = useState("5");
  const [continuous, setContinuous] = useState(true);
  const [days, setDays] = useState(7);
  const [startDate, setStartDate] = useState<string | null>(iso(today));
  const [endDate, setEndDate] = useState<string | null>(null);
  const request = useRef<{ key: string; id: string } | null>(null);

  const post = data.posts.find((p) => p.id === postId) ?? null;
  const kind = post?.kind ?? "text";
  const resolved = resolveObjective(objective, kind);
  const button = resolved ? (resolved.ctas.includes(cta) ? cta : (resolved.ctas[0] ?? "")) : "";
  const target = resolved ? boostTarget(resolved, destination) : { error: "Choisissez un objectif." };
  const allowed = placementsFor(kind);
  const chosen = (placements ?? allowed).filter((p) => allowed.includes(p));
  const clean = cleanAudience(audience);
  const plan = boostPlan({ budgetMode, budget: budget.trim().replace(",", "."), continuous, days, startDate, endDate }, limits, Date.now());
  const money = (minor: number) => formatCoinPrice(String(minor), limits.exponent, limits.currency);
  const bought = "error" in plan ? 0 : plannedImpressions(plan.amountMinor, limits.cpmMinor);
  const input = { postId, objective, cta: button, destination, audience: clean, placements: chosen, externals: [] as string[], budgetMode, budget: budget.trim().replace(",", "."), continuous, days, startDate: continuous ? null : startDate, endDate: continuous ? null : endDate };

  const numbers = useQuery({ queryKey: ["boost-estimate", postId, JSON.stringify(clean)], queryFn: () => estimate({ data: { postId, audience: clean } }), enabled: Boolean(postId) && (step === 3 || step >= 6), staleTime: 60_000 });
  const keep = useMutation({ mutationFn: () => saveAudience({ data: { name: audienceName, audience: clean } }), onSuccess: () => { void cache.invalidateQueries({ queryKey: ["boost"] }); setAudienceName(""); toast.success("Audience enregistrée"); }, onError: (e) => toast.error(e.message) });
  const drop = useMutation({ mutationFn: (id: string) => removeAudience({ data: { id } }), onSuccess: () => { void cache.invalidateQueries({ queryKey: ["boost"] }); setSavedId(null); toast.success("Audience supprimée"); }, onError: (e) => toast.error(e.message) });
  const pay = useMutation({ mutationFn: async () => {
    const key = JSON.stringify(input);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    return start({ data: { ...input, requestId: request.current.id } });
  }, onSuccess: (result) => {
    void cache.invalidateQueries({ queryKey: ["boost"] });
    if (result.url) window.location.assign(result.url);
    else { toast.info("Cette campagne existe déjà : consultez son statut dans vos campagnes"); onClose(); }
  }, onError: (e) => toast.error(e.message) });

  const problems: (string | null)[] = [
    post ? null : "Choisissez une publication.",
    resolved ? null : "Choisissez un objectif disponible pour cette publication.",
    "error" in target ? target.error : null,
    clean.type === "manual" && clean.ageMin !== null && clean.ageMax !== null && clean.ageMin > clean.ageMax ? "L’âge minimum dépasse l’âge maximum." : null,
    chosen.length ? null : "Choisissez au moins un emplacement.",
    "error" in plan ? plan.error : null,
    null, null,
  ];
  const problem = problems[step] ?? null;
  const firstProblem = problems.findIndex(Boolean);
  const patch = (next: Partial<BoostAudience>) => { setSavedId(null); setAudience((a) => ({ ...a, ...next })); };
  const audienceLabel = savedId ? `Audience enregistrée « ${data.audiences.find((a) => a.id === savedId)?.name ?? ""} »` : (BOOST_AUDIENCES.find((a) => a.id === clean.type)?.label ?? "");
  const countriesLabel = clean.type !== "manual" ? "Définis par PANU selon l’audience" : clean.countries.length ? clean.countries.map((c) => findCountry(c)?.name ?? c).join(", ") : "Tous les pays";
  const placementsLabel = chosen.map((p) => BOOST_PLACEMENTS.find((x) => x.id === p)?.label ?? p).join(", ");
  const destinationLabel = "error" in target ? "—" : ({ post: "La publication", profile: "Votre profil", message: "Une conversation avec vous", link: target.value, call: target.value } as Record<string, string>)[target.type] ?? "";
  const matches = COUNTRIES.filter((c) => !countrySearch.trim() || c.name.toLowerCase().includes(countrySearch.trim().toLowerCase())).slice(0, countrySearch.trim() ? 40 : 12);

  const Row = ({ label, value, to }: { label: string; value: ReactNode; to: number }) => <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-t border-border py-2.5 first:border-t-0">
    <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="break-words text-sm text-foreground">{value}</p></div>
    <Button variant="ghost" size="sm" className="shrink-0" aria-label={`Modifier : ${label}`} onClick={() => setStep(to)}><Pencil />Modifier</Button>
  </div>;
  const Estimates = () => <div className="space-y-3">
    {numbers.isPending ? <p className="text-sm text-muted-foreground">Calcul en cours…</p> : numbers.isError ? <p role="alert" className="text-sm text-destructive">Calcul impossible : {numbers.error.message}</p> : <>
      <div className="grid grid-cols-2 gap-2">
        {(resolved?.metrics ?? []).map((m) => <div key={m} className="rounded-xl border border-border p-3">
          <p className="text-xs text-muted-foreground">{BOOST_METRIC_LABEL[m]}</p>
          {m === "impressions" ? <><p className="text-lg font-semibold text-foreground" data-testid="boost-impressions">{bought.toLocaleString("fr-FR")}</p><p className="text-xs text-muted-foreground">affichages prévus par le tarif</p></>
            : m === "reach" ? <><p className="text-lg font-semibold text-foreground" data-testid="boost-reach">jusqu’à {Math.min(numbers.data.reach, bought).toLocaleString("fr-FR")}</p><p className="text-xs text-muted-foreground">sur {numbers.data.reach.toLocaleString("fr-FR")} membres PANU correspondant à l’audience</p></>
            : <p className="text-sm font-medium text-muted-foreground">Prévision indisponible</p>}
        </div>)}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">Données réelles de cette publication à ce jour : {numbers.data.post.views.toLocaleString("fr-FR")} vues · {numbers.data.post.likes.toLocaleString("fr-FR")} J’aime · {numbers.data.post.comments.toLocaleString("fr-FR")} commentaires · {numbers.data.post.shares.toLocaleString("fr-FR")} partages.</p>
    </>}
    <p className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-xl border border-border p-3 text-xs leading-relaxed text-muted-foreground"><Info className="size-4 text-accent" /><span>Prévisions non garanties. Les affichages découlent du tarif de PANU ({money(limits.cpmMinor)} pour 1 000 affichages) appliqué à votre budget. La portée ne peut pas dépasser le nombre réel de membres correspondant à votre audience. Vues, clics, interactions et abonnés ne sont pas chiffrés : aucune campagne n’ayant encore été diffusée, PANU n’a pas de données pour les prévoir et n’invente aucun chiffre.</span></p>
  </div>;

  return <section aria-labelledby="boost-step" className="space-y-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <div className="min-w-0"><p className="text-xs text-muted-foreground">Étape {step + 1} sur {STEPS.length}</p><h2 id="boost-step" className="truncate text-lg font-semibold tracking-normal">{STEPS[step]}</h2></div>
      <Button variant="ghost" size="sm" onClick={onClose}><X />Fermer</Button>
    </div>
    <div className="grid grid-cols-8 gap-1" aria-hidden="true">{STEPS.map((s, i) => <span key={s} className={cn("h-1 rounded-full", i <= step ? "bg-accent" : "bg-muted")} />)}</div>

    {step === 0 ? (post ? <div className="space-y-3">
      {picking ? <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-2xl border border-border" aria-label="Vos publications">{data.posts.map((p) => <li key={p.id}>
        <button type="button" onClick={() => { setPostId(p.id); setPicking(false); }} className={cn("grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left hover:bg-muted/60", p.id === postId && "bg-accent/10")}>
          {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" className="size-12 rounded-lg object-cover" /> : <span className="grid size-12 place-items-center rounded-lg bg-muted text-[10px] text-muted-foreground">{({ video: "Vidéo", image: "Photo", text: "Texte", audio: "Son" } as const)[p.kind]}</span>}
          <span className="min-w-0"><span className="block truncate text-sm text-foreground">{p.label}</span><span className="block text-xs text-muted-foreground">{({ video: "Vidéo", image: "Photo", text: "Texte", audio: "Son" } as const)[p.kind]} · {new Date(p.date).toLocaleDateString("fr-FR")}</span></span>
          {p.id === postId ? <Check className="size-4 text-accent" /> : null}
        </button></li>)}</ul> : <PostPreview post={post} creator={data.creator} />}
      <Button variant="outline" className="w-full" onClick={() => setPicking((v) => !v)}><Pencil />{picking ? "Garder cette publication" : "Changer de publication"}</Button>
      <p className="text-xs text-muted-foreground">La publication d’origine n’est jamais modifiée par sa promotion.</p>
    </div> : <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Vous n’avez pas encore de publication à booster.</p>) : null}

    {step === 1 ? <div role="radiogroup" aria-label="Quel est votre objectif ?" className="space-y-2">{BOOST_OBJECTIVES.map((o) => { const blocked = objectiveBlocker(o, kind); return <Choice key={o.id} checked={objective === o.id} disabled={Boolean(blocked)} onSelect={() => { setObjective(o.id); setCta(""); setDestination(""); }} title={o.label} note={blocked} {...(o.id === "auto" ? { hint: kind === "video" ? "Pour cette vidéo : augmenter les vues." : "Pour cette publication : augmenter les interactions." } : {})} />; })}</div> : null}

    {step === 2 && resolved && post ? <div className="space-y-3">
      <PostPreview post={post} creator={data.creator} cta={button} />
      <p className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-xl border border-accent/40 bg-accent/10 p-3 text-sm text-foreground"><Check className="size-4 text-accent" /><span>Pour l’objectif « {resolved.label} », le bouton est : <b>{button}</b>. Il ouvre : {destinationLabel}.</span></p>
      {resolved.ctas.length > 1 ? <div role="radiogroup" aria-label="Texte du bouton" className="grid grid-cols-2 gap-2">{resolved.ctas.map((c) => <Choice key={c} checked={button === c} onSelect={() => setCta(c)} title={c} />)}</div> : null}
      {resolved.destination === "link" ? <label className="grid gap-1.5 text-xs text-muted-foreground"><span>Lien ouvert par le bouton{resolved.fallback ? " (facultatif)" : ""}</span><Input inputMode="url" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="https://" className="bg-surface text-foreground" /></label> : null}
      {resolved.destination === "call" ? <label className="grid gap-1.5 text-xs text-muted-foreground"><span>Numéro appelé par le bouton</span><Input inputMode="tel" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="+243 …" className="bg-surface text-foreground" /></label> : null}
    </div> : null}

    {step === 3 ? <div className="space-y-3">
      <div role="radiogroup" aria-label="Type d’audience" className="space-y-2">
        {BOOST_AUDIENCES.map((a) => <Choice key={a.id} checked={!savedId && audience.type === a.id} onSelect={() => { setSavedId(null); setAudience((prev) => ({ ...prev, type: a.id })); }} title={a.label} hint={a.hint} />)}
        <p className="pt-1 text-xs font-medium text-muted-foreground">Audiences enregistrées</p>
        {data.audiences.length ? data.audiences.map((a) => <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Choice checked={savedId === a.id} onSelect={() => { setSavedId(a.id); setAudience(a.audience); }} title={a.name} hint={a.audience.countries.length ? `${a.audience.countries.length} pays` : "Tous les pays"} />
          <Button variant="ghost" size="icon" aria-label={`Supprimer l’audience ${a.name}`} disabled={drop.isPending} onClick={() => drop.mutate(a.id)}><Trash2 /></Button>
        </div>) : <p className="text-xs text-muted-foreground">Aucune pour l’instant : configurez un ciblage manuel puis enregistrez-le.</p>}
      </div>
      {audience.type === "manual" ? <div className={cn(card, "space-y-4")}>
        <fieldset className="space-y-2"><legend className="text-xs text-muted-foreground">Pays ({clean.countries.length ? `${clean.countries.length} sélectionné${clean.countries.length > 1 ? "s" : ""}` : "tous les pays"})</legend>
          {clean.countries.length ? <div className="flex flex-wrap gap-2">{clean.countries.map((c) => <button key={c} type="button" onClick={() => patch({ countries: audience.countries.filter((x) => x !== c) })} aria-label={`Retirer ${findCountry(c)?.name ?? c}`} className="flex items-center gap-1 rounded-full border border-accent bg-accent/15 px-2.5 py-1 text-xs text-foreground">{countryFlag(c)} {findCountry(c)?.name ?? c}<X className="size-3" /></button>)}</div> : null}
          <Input value={countrySearch} onChange={(e) => setCountrySearch(e.target.value)} placeholder="Rechercher un pays" aria-label="Rechercher un pays" className="bg-background text-foreground" />
          <ul className="max-h-52 overflow-y-auto rounded-xl border border-border" aria-label="Pays">{matches.map((c) => { const on = audience.countries.includes(c.code); return <li key={c.code}>
            <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-3 py-2 text-sm text-foreground hover:bg-muted/60"><Checkbox checked={on} disabled={!on && audience.countries.length >= BOOST_MAX_COUNTRIES} onCheckedChange={() => patch({ countries: toggleItem(audience.countries, c.code) })} /><span className="truncate">{countryFlag(c.code)} {c.name}</span></label></li>; })}</ul>
          {!countrySearch.trim() ? <p className="text-xs text-muted-foreground">Tapez un nom pour trouver un autre pays.</p> : null}
        </fieldset>
        <fieldset className="space-y-2"><legend className="text-xs text-muted-foreground">Régions et villes (facultatif)</legend>
          {audience.cities.length ? <div className="flex flex-wrap gap-2">{audience.cities.map((c) => <button key={c} type="button" onClick={() => patch({ cities: audience.cities.filter((x) => x !== c) })} aria-label={`Retirer ${c}`} className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-foreground">{c}<X className="size-3" /></button>)}</div> : null}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = city.trim(); if (v && audience.cities.length < 20) { patch({ cities: toggleItem(audience.cities.filter((x) => x !== v), v) }); setCity(""); } }}>
            <Input value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} placeholder="Ex : Kinshasa" aria-label="Ville ou région" className="min-w-0 flex-1 bg-background text-foreground" /><Button type="submit" variant="outline" disabled={!city.trim()}>Ajouter</Button>
          </form>
        </fieldset>
        <fieldset className="space-y-2"><legend className="text-xs text-muted-foreground">Âge</legend>
          <label className="flex items-center gap-2 text-sm text-foreground"><Checkbox checked={audience.ageMin !== null} onCheckedChange={(on) => patch(on ? { ageMin: 18, ageMax: BOOST_AGE.max } : { ageMin: null, ageMax: null })} />Limiter par âge</label>
          {audience.ageMin !== null ? <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-xs text-muted-foreground"><span>Âge minimum</span><Input type="number" min={BOOST_AGE.min} max={BOOST_AGE.max} value={audience.ageMin} onChange={(e) => patch({ ageMin: Math.min(BOOST_AGE.max, Math.max(BOOST_AGE.min, Number(e.target.value) || BOOST_AGE.min)) })} className="bg-background text-foreground" /></label>
            <label className="grid gap-1.5 text-xs text-muted-foreground"><span>Âge maximum (65 = 65 ans et plus)</span><Input type="number" min={BOOST_AGE.min} max={BOOST_AGE.max} value={audience.ageMax ?? BOOST_AGE.max} onChange={(e) => patch({ ageMax: Math.min(BOOST_AGE.max, Math.max(BOOST_AGE.min, Number(e.target.value) || BOOST_AGE.max)) })} className="bg-background text-foreground" /></label>
          </div> : null}
          {audience.ageMin !== null ? <p className="text-xs text-muted-foreground">Seuls les membres ayant indiqué leur date de naissance sont comptés.</p> : null}
        </fieldset>
        <Chips label="Centres d’intérêt" all={BOOST_INTERESTS} value={audience.interests} onChange={(interests) => patch({ interests })} />
        <Chips label="Langues" all={BOOST_LANGUAGES} value={audience.languages} onChange={(languages) => patch({ languages })} />
        <p className="text-xs text-muted-foreground">Centres d’intérêt et langues sont enregistrés avec la campagne ; ils ne réduisent pas encore le nombre de membres compté ci-dessous.</p>
        <form className="flex gap-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (audienceName.trim()) keep.mutate(); }}>
          <Input value={audienceName} onChange={(e) => setAudienceName(e.target.value)} maxLength={60} placeholder="Nom de l’audience" aria-label="Nom de l’audience à enregistrer" className="min-w-0 flex-1 bg-background text-foreground" /><Button type="submit" variant="outline" disabled={keep.isPending || !audienceName.trim()}>Enregistrer</Button>
        </form>
      </div> : null}
      <p role="status" className="rounded-xl border border-border p-3 text-sm text-foreground">{numbers.isPending ? "Comptage des membres…" : numbers.isError ? "Comptage indisponible pour le moment." : <>Membres PANU correspondant aujourd’hui : <b>{numbers.data.reach.toLocaleString("fr-FR")}</b></>}</p>
      <p className="text-xs text-muted-foreground">Les audiences des plateformes externes ne sont pas proposées : aucun compte publicitaire externe n’est connecté.</p>
    </div> : null}

    {step === 4 ? <div className="space-y-3">
      <fieldset className={cn(card, "space-y-1")}><legend className="px-1 text-sm font-semibold text-foreground">Diffusion sur PANU</legend>
        {BOOST_PLACEMENTS.map((p) => { const ok = allowed.includes(p.id); return <label key={p.id} className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm text-foreground", !ok && "opacity-55")}>
          <Checkbox checked={chosen.includes(p.id)} disabled={!ok} onCheckedChange={() => setPlacements(toggleItem(chosen, p.id))} /><span className="truncate">{p.label}</span>{ok ? null : <span className="text-xs text-muted-foreground">Vidéos seulement</span>}</label>; })}
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm text-foreground opacity-55"><Checkbox checked={false} disabled aria-label="PANU TV" /><span>PANU TV</span><span className="text-xs text-muted-foreground">Bientôt</span></div>
      </fieldset>
      <fieldset className={cn(card, "space-y-1")}><legend className="px-1 text-sm font-semibold text-foreground">Plateformes externes</legend>
        {BOOST_EXTERNALS.map((name) => <div key={name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm text-foreground">
          <Checkbox checked={false} disabled aria-label={name} /><span className="truncate opacity-70">{name}</span><span className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"><Lock className="size-3" />Connexion requise</span></div>)}
        <p className="pt-2 text-xs leading-relaxed text-muted-foreground">Aucune de ces plateformes n’est connectée à PANU par son intégration officielle : elles ne peuvent ni être sélectionnées ni être facturées. Aucune diffusion externe n’est simulée.</p>
      </fieldset>
      <p className="text-xs text-muted-foreground">Répartition du budget : 100 % sur PANU ({placementsLabel || "aucun emplacement"}).</p>
    </div> : null}

    {step === 5 ? <div className="space-y-4">
      <div role="radiogroup" aria-label="Durée" className="space-y-2">
        <Choice checked={continuous} onSelect={() => setContinuous(true)} title="Diffusion continue" hint="Budget quotidien, jusqu’à la mise en pause, l’arrêt ou la fin des jours payés d’avance." />
        <Choice checked={!continuous} onSelect={() => setContinuous(false)} title="Diffusion programmée" hint="Avec une date de début et une date de fin." />
      </div>
      {continuous ? <label className="grid gap-1.5 text-xs text-muted-foreground"><span>Jours payés d’avance (1 à {limits.maxDays})</span><Input type="number" min={1} max={limits.maxDays} value={days} onChange={(e) => setDays(Math.min(30, Math.max(1, Math.round(Number(e.target.value)) || 1)))} className="bg-surface text-foreground" /></label>
        : <div className="grid grid-cols-2 gap-3"><DateField label="Du" value={startDate} min={today} onChange={setStartDate} /><DateField label="Au" value={endDate} min={startDate ? new Date(new Date(`${startDate}T00:00:00`).getTime() + 86_400_000) : today} onChange={setEndDate} /></div>}
      {continuous ? null : <div role="radiogroup" aria-label="Type de budget" className="grid grid-cols-2 gap-2">
        <Choice checked={budgetMode === "daily"} onSelect={() => setBudgetMode("daily")} title="Budget quotidien" />
        <Choice checked={budgetMode === "total"} onSelect={() => setBudgetMode("total")} title="Budget total" />
      </div>}
      <label className="grid gap-1.5 text-xs text-muted-foreground"><span>{continuous || budgetMode === "daily" ? "Budget quotidien" : "Budget total"} ({limits.currency})</span><Input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="5" className="bg-surface text-lg font-semibold text-foreground" /></label>
      <p className="text-xs text-muted-foreground">Montant total d’une campagne : de {money(limits.minMinor)} à {money(limits.maxMinor)}, limites fixées par PANU.</p>
      {"error" in plan ? null : <dl className={cn(card, "grid grid-cols-2 gap-3 text-sm")}>
        <div><dt className="text-xs text-muted-foreground">Durée totale</dt><dd className="font-semibold text-foreground">{plan.days} jour{plan.days > 1 ? "s" : ""}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Budget quotidien</dt><dd className="font-semibold text-foreground">{money(plan.dailyMinor)}</dd></div>
        <div className="col-span-2"><dt className="text-xs text-muted-foreground">Budget prévisionnel à payer</dt><dd className="text-xl font-bold text-accent" data-testid="boost-total">{money(plan.amountMinor)}</dd></div>
      </dl>}
      {continuous ? <p className="text-xs leading-relaxed text-muted-foreground">Le paiement se fait en une fois : aucun prélèvement automatique n’a lieu. Une pause ne consomme pas les jours payés.</p> : null}
    </div> : null}

    {step === 6 ? <Estimates /> : null}

    {step === 7 && post && resolved && !("error" in plan) ? <div className="space-y-4">
      <div className={card}>
        <Row label="Publication" value={post.label} to={0} />
        <Row label="Créateur" value={`${data.creator.name} · @${data.creator.username}`} to={0} />
        <Row label="Objectif" value={objective === "auto" ? `Automatique · ${resolved.label}` : resolved.label} to={1} />
        <Row label="Bouton d’action" value={`${button} → ${destinationLabel}`} to={2} />
        <Row label="Audience" value={audienceLabel} to={3} />
        <Row label="Pays sélectionnés" value={countriesLabel} to={3} />
        <Row label="Plateformes" value="PANU" to={4} />
        <Row label="Emplacements" value={placementsLabel} to={4} />
        <Row label="Budget quotidien" value={money(plan.dailyMinor)} to={5} />
        <Row label="Budget total" value={money(plan.amountMinor)} to={5} />
        <Row label="Durée" value={`${plan.days} jour${plan.days > 1 ? "s" : ""} · ${continuous ? "diffusion continue" : "diffusion programmée"}`} to={5} />
        <Row label="Dates" value={continuous ? "Début à la confirmation du paiement" : `Du ${startDate ? fr(startDate) : "—"} au ${endDate ? fr(endDate) : "—"}`} to={5} />
        <Row label="Résultats estimés" value={numbers.data ? `${bought.toLocaleString("fr-FR")} affichages prévus · portée jusqu’à ${Math.min(numbers.data.reach, bought).toLocaleString("fr-FR")} membres PANU · non garantis` : "Calcul en cours"} to={6} />
        <Row label="Frais" value="Aucuns frais ajoutés par PANU" to={5} />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t border-border pt-3"><p className="text-sm font-semibold text-foreground">Montant final</p><p className="text-xl font-bold text-accent">{money(plan.amountMinor)}</p></div>
      </div>
      <div className={cn(card, "space-y-3")}>
        <p className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 text-sm font-semibold text-foreground"><ShieldCheck className="size-6 text-accent" />Paiement sécurisé via OPTGateway</p>
        <p className="text-xs leading-relaxed text-muted-foreground">Mobile Money, illicocash ou carte, sur la page d’OPTGateway. Le retour sur PANU ne prouve rien : la campagne n’est activée qu’après la confirmation du paiement par OPTGateway.</p>
        {firstProblem >= 0 && firstProblem < 7 ? <p role="alert" className="text-sm text-destructive">{problems[firstProblem]}</p> : null}
        <Button size="lg" className="w-full" disabled={pay.isPending || firstProblem >= 0} onClick={() => pay.mutate()}><Lock />{pay.isPending ? "Préparation…" : "Payer maintenant"}</Button>
      </div>
    </div> : null}

    {problem && step < 7 ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
    <div className="grid grid-cols-2 gap-3">
      <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}><ArrowLeft />Retour</Button>
      {step < 7 ? <Button disabled={Boolean(problem)} onClick={() => { setPicking(false); setStep((s) => s + 1); }}>Continuer<ArrowRight /></Button> : <span />}
    </div>
  </section>;
}
