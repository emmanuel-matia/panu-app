import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, Note } from "@/components/settings/controls";
import { CoinField, CoinSelect } from "@/features/wallet/CoinControls";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { countryFlag, findCountry } from "@/lib/countries";
import { formatGiftMoney } from "@/lib/gifts-data";
import { cancelVerification, getVerification, submitVerification } from "@/lib/verification.functions";
import { canStartVerification, checkVerificationFile, VERIFICATION_CATEGORIES, VERIFICATION_STATUS_LABELS, VERIFICATION_STEPS, VERIFICATION_TIERS, verificationFileName, verificationSubmitSchema } from "@/lib/verification-rules";
import { VerifiedBadge } from "./VerifiedBadge";

function FilePick({ label, hint, file, onPick }: { label: string; hint: string; file: File | null; onPick: (f: File | null) => void }) {
  return <label className="block space-y-1.5 rounded-xl border border-dashed border-border p-3 text-sm">
    <span className="font-medium text-foreground">{label}</span>
    <span className="block text-xs text-muted-foreground">{hint}</span>
    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-brand file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary-foreground" onChange={(e) => {
      const f = e.target.files?.[0] ?? null;
      const problem = f ? checkVerificationFile(f) : null;
      if (problem) { toast.error(problem); e.target.value = ""; onPick(null); return; }
      onPick(f);
    }} />
    {file ? <span className="block truncate text-xs text-accent">{file.name}</span> : null}
  </label>;
}

/** Panu Verified: four steps (Formule, Identité, Pièce, Envoi). The founder reviews each request by hand. */
export function VerifiedPage() {
  const { user } = useAuth();
  const fetch = useServerFn(getVerification);
  const send = useServerFn(submitVerification);
  const cancel = useServerFn(cancelVerification);
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ["verification"], queryFn: () => fetch() });
  const [step, setStep] = useState(0);
  const [tier, setTier] = useState<string>("pro");
  const [fullName, setFullName] = useState("");
  const [category, setCategory] = useState<string>("personal");
  const [piece, setPiece] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const refresh = () => { void cache.invalidateQueries({ queryKey: ["verification"] }); void cache.invalidateQueries({ queryKey: ["payouts"] }); };
  const submit = useMutation({
    mutationFn: async () => {
      if (!user || !piece || !selfie) throw new Error("Ajoutez votre pièce d’identité et votre selfie.");
      const id = crypto.randomUUID();
      const document = `${user.id}/${verificationFileName("piece", piece.type, id)}`;
      const selfiePath = `${user.id}/${verificationFileName("selfie", selfie.type, id)}`;
      const input = verificationSubmitSchema.safeParse({ tier, category, fullName, document, selfie: selfiePath, consent });
      if (!input.success) throw new Error(input.error.errors[0]?.message ?? "Demande invalide");
      for (const [path, file] of [[document, piece], [selfiePath, selfie]] as const) {
        const { error } = await supabase.storage.from("identity-documents").upload(path, file, { contentType: file.type });
        if (error) throw new Error("L’envoi du fichier a échoué. Vérifiez votre connexion puis réessayez.");
      }
      return send({ data: input.data });
    },
    onSuccess: () => { refresh(); setStep(0); setPiece(null); setSelfie(null); setConsent(false); toast.success("Demande envoyée à l’équipe PANU"); },
    onError: (e) => toast.error(e.message),
  });
  const undo = useMutation({ mutationFn: () => cancel(), onSuccess: () => { refresh(); toast.success("Demande retirée, fichiers supprimés"); }, onError: (e) => toast.error(e.message) });
  if (q.isPending) return <Card><Note>Chargement de votre certification…</Note></Card>;
  if (q.isError || !q.data) return <Card><p role="alert" className="text-sm text-destructive">Votre certification ne peut pas être confirmée pour l’instant.</p></Card>;
  const state = q.data;
  const country = findCountry(state.territory.country_code);
  const chosen = state.tiers.find((t) => t.tier === tier);
  const price = (t: string) => { const row = state.tiers.find((x) => x.tier === t); return row ? `${formatGiftMoney(row.price_minor, row.exponent, row.currency)} / mois` : "Prix indisponible"; };
  const tierName = (t: string) => VERIFICATION_TIERS.find((x) => x.tier === t)?.name ?? t;

  if (state.verified) return <Card title="Panu Verified">
    <div className="flex flex-wrap items-center gap-2"><VerifiedBadge /><span className="text-sm text-foreground">{state.founder ? "Compte officiel du fondateur de PANU" : "Votre compte est certifié"}</span></div>
    {state.request?.status === "approved" ? <Note>Formule {tierName(state.request.tier)} · approuvée le {state.request.reviewed_at ? new Date(state.request.reviewed_at).toLocaleDateString("fr-FR") : "—"}. Votre pièce et votre selfie ont été supprimés après l’examen.</Note> : null}
  </Card>;

  if (state.request?.status === "pending") return <Card title="Panu Verified">
    <p className="flex items-center gap-2 text-sm font-medium text-gold"><ShieldCheck className="size-4" />En attente de validation par l’équipe PANU</p>
    <Note>Formule {tierName(state.request.tier)} ({price(state.request.tier)}) · {state.request.full_name} · envoyée le {new Date(state.request.created_at).toLocaleDateString("fr-FR")}. Aucun paiement n’a été prélevé. Le badge apparaît seulement après la décision de l’équipe.</Note>
    <Button variant="outline" size="sm" disabled={undo.isPending} onClick={() => undo.mutate()}>Retirer ma demande et supprimer mes fichiers</Button>
  </Card>;

  return <Card title="Panu Verified">
    {state.request?.status === "rejected" ? <p role="status" className="rounded-xl border border-destructive/40 p-3 text-xs text-muted-foreground"><b className="text-destructive">Demande précédente rejetée.</b> {state.request.decision_note ? `Motif : ${state.request.decision_note}. ` : ""}Vous pouvez envoyer une nouvelle demande.</p> : null}
    <ol aria-label="Étapes de la certification" className="grid grid-cols-4 gap-1 text-center text-[0.6875rem]">{VERIFICATION_STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className={`rounded-full border px-1 py-1.5 font-semibold ${i === step ? "border-transparent bg-brand text-primary-foreground" : i < step ? "border-accent text-accent" : "border-border text-muted-foreground"}`}>{i + 1}. {s}</li>)}</ol>

    {step === 0 ? <div role="radiogroup" aria-label="Formule" className="space-y-2">{VERIFICATION_TIERS.map((t) => <button key={t.tier} type="button" role="radio" aria-checked={tier === t.tier} onClick={() => setTier(t.tier)} className={`block w-full rounded-2xl border p-3 text-left ${tier === t.tier ? "border-accent bg-accent/10" : "border-border"}`}>
      <span className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-foreground">{t.name}{t.popular ? <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-[0.625rem] font-bold text-gold-foreground">Populaire</span> : null}</span><span className="shrink-0 text-sm font-semibold text-gold">{price(t.tier)}</span></span>
      <ul className="mt-2 space-y-1 text-xs text-muted-foreground">{t.features.map((f) => <li key={f} className="flex gap-1.5"><Check className="mt-0.5 size-3 shrink-0 text-accent" aria-hidden="true" />{f}</li>)}</ul>
    </button>)}</div> : null}

    {step === 1 ? <div className="space-y-3">
      <CoinField label="Nom légal complet (comme sur votre pièce d’identité)"><Input maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} /></CoinField>
      <div className="text-xs text-muted-foreground"><p>Pays détecté</p><p className="mt-1 text-sm text-foreground">{country ? `${countryFlag(country.code)} ${country.name}` : "Pas encore détecté sur cet appareil"}</p></div>
      <CoinSelect label="Catégorie de compte" value={category} onChange={setCategory} options={VERIFICATION_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />
    </div> : null}

    {step === 2 ? <div className="space-y-3">
      <FilePick label="Pièce d’identité officielle" hint="Carte d’identité, passeport, carte d’électeur ou permis. JPEG, PNG, WebP ou PDF, 10 Mo au maximum." file={piece} onPick={setPiece} />
      <FilePick label="Selfie de confirmation" hint="Une photo de votre visage, nette, en tenant votre pièce si possible." file={selfie} onPick={setSelfie} />
      <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>J’accepte que ma pièce et mon selfie soient examinés par l’équipe PANU, uniquement pour vérifier mon identité. Ils ne sont jamais publics, aucune reconnaissance faciale automatique n’est utilisée, et ils sont supprimés dès la décision ou si je retire ma demande.</span></label>
    </div> : null}

    {step === 3 ? <div className="space-y-2 text-sm">
      <p>Formule : <b>{tierName(tier)}</b> · <b className="text-gold">{price(tier)}</b></p>
      <p className="text-muted-foreground">Nom légal : {fullName.trim() || "—"} · {VERIFICATION_CATEGORIES.find((c) => c.value === category)?.label}</p>
      <p className="rounded-xl border border-gold/50 p-3 text-xs leading-relaxed text-muted-foreground"><b className="text-gold">Paiement de la formule : pas encore ouvert dans PANU.</b> Aucun montant n’est prélevé à l’envoi. L’équipe PANU examine votre demande et vous indique comment régler la formule avant d’attribuer le badge.</p>
    </div> : null}

    <div className="flex gap-2">
      {step > 0 ? <Button type="button" variant="outline" size="sm" onClick={() => setStep(step - 1)}>Retour</Button> : null}
      {step < 3 ? <Button type="button" size="sm" disabled={(step === 0 && !chosen) || (step === 1 && fullName.trim().length < 3) || (step === 2 && (!piece || !selfie || !consent))} onClick={() => setStep(step + 1)}>Continuer</Button>
        : <Button type="button" size="sm" disabled={submit.isPending || !canStartVerification(state)} onClick={() => submit.mutate()}>{submit.isPending ? "Envoi…" : "Envoyer ma demande"}</Button>}
    </div>
  </Card>;
}
