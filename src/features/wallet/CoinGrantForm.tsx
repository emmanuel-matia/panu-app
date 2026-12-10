import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Search, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStepUp } from "@/components/security/StepUp";
import { findCoinGrantUser, grantCoins } from "@/lib/coins.functions";
import type { AdminCoinsData } from "@/lib/coins-data";
import { coinGrantSchema, formatCoinPrice } from "@/lib/coins-rules";
import { isStepUpRequiredError } from "@/lib/passkey-rules";
import { GRANT_CHANNELS } from "@/lib/play-billing-rules";
import { CoinField, CoinSelect } from "./CoinControls";

type Member = { id: string; username: string; displayName: string | null; balance: string };

/** Founder only: records Coins for a member after a payment the founder verified himself. The database enforces every rule. */
export function CoinGrantForm({ data }: { data: AdminCoinsData }) {
  const find = useServerFn(findCoinGrantUser);
  const grant = useServerFn(grantCoins);
  const cache = useQueryClient();
  const stepUp = useStepUp();
  const [username, setUsername] = useState("");
  const [member, setMember] = useState<Member | null>(null);
  const [priceId, setPriceId] = useState("");
  const [channel, setChannel] = useState<string>("mobile_money");
  const [reference, setReference] = useState("");
  const [fee, setFee] = useState("");
  const [note, setNote] = useState("");
  const request = useRef<string | null>(null);
  const prices = data.prices.flatMap((p) => { const pack = data.packs.find((k) => k.id === p.pack_id); return pack ? [{ ...p, pack }] : []; }).sort((a, b) => Number(BigInt(a.pack.coins) - BigInt(b.pack.coins)));
  const price = prices.find((p) => p.id === priceId);
  const lookup = useMutation({ mutationFn: () => find({ data: { username } }), onSuccess: (m) => setMember(m), onError: (e) => { setMember(null); toast.error(e.message); } });
  const submit = useMutation({ mutationFn: (input: Parameters<typeof grant>[0]) => grant(input), onSuccess: (result) => {
    request.current = null;
    toast.success(result.duplicate ? "Cette attribution était déjà enregistrée" : `${BigInt(result.coins).toLocaleString("fr-FR")} Coins attribués`);
    setMember((old) => old ? { ...old, balance: result.balance } : old); setReference(""); setFee(""); setNote("");
    void cache.invalidateQueries({ queryKey: ["admin", "coins"] });
  }, onError: (error, variables) => {
    if (isStepUpRequiredError(error.message)) stepUp.request(() => submit.mutate(variables)); else toast.error(error.message);
  } });
  function send() {
    if (!member || !price) { toast.error("Vérifiez le membre et choisissez un pack"); return; }
    request.current ??= crypto.randomUUID();
    const input = coinGrantSchema.safeParse({ userId: member.id, priceId: price.id, requestId: request.current, channel, reference, fee: fee.replace(",", "."), exponent: price.exponent, note });
    if (!input.success) { toast.error(input.error.errors[0]?.message ?? "Attribution invalide"); return; }
    submit.mutate({ data: input.data });
  }
  return <form onSubmit={(e) => { e.preventDefault(); send(); }} className="space-y-4" aria-label="Attribuer des Coins">
    {stepUp.dialog}
    <p className="text-xs leading-relaxed text-muted-foreground">À utiliser uniquement après avoir constaté vous-même le paiement (relevé Mobile Money, banque ou carte). L’attribution est définitive, enregistrée comme un achat et inscrite au journal. Une même référence ne peut servir qu’une fois.</p>
    <CoinField label="Nom d’utilisateur du membre"><div className="flex items-center gap-2"><Input required maxLength={64} placeholder="@nom" value={username} onChange={(e) => { setUsername(e.target.value); setMember(null); request.current = null; }} /><Button type="button" variant="outline" size="icon" title="Vérifier le membre" aria-label="Vérifier le membre" disabled={!username.trim() || lookup.isPending} onClick={() => lookup.mutate()}><Search /></Button></div></CoinField>
    {member ? <p className="flex items-center gap-2 text-sm"><BadgeCheck className="size-4 shrink-0 text-accent" /><span className="min-w-0 truncate"><span className="font-semibold">{member.displayName || member.username}</span> · @{member.username} · solde {BigInt(member.balance).toLocaleString("fr-FR")} Coins</span></p> : null}
    <CoinSelect label="Pack payé" value={priceId} onChange={(v) => { setPriceId(v); request.current = null; }} options={prices.map((p) => ({ value: p.id, label: `${BigInt(p.pack.coins).toLocaleString("fr-FR")} Coins · ${formatCoinPrice(p.amount_minor, p.exponent, p.currency)} · ${p.country}` }))} />
    <CoinSelect label="Moyen de paiement utilisé" value={channel} onChange={setChannel} options={GRANT_CHANNELS.map((c) => ({ value: c.value, label: c.label }))} />
    <CoinField label="Référence du paiement reçu"><Input required minLength={4} maxLength={160} value={reference} onChange={(e) => { setReference(e.target.value); request.current = null; }} /></CoinField>
    <CoinField label={`Frais prélevés sur ce paiement${price ? ` (${price.currency})` : ""} — 0 s’il n’y en a pas`}><Input required inputMode="decimal" maxLength={17} value={fee} onChange={(e) => setFee(e.target.value)} /></CoinField>
    <CoinField label="Note interne (facultatif)"><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></CoinField>
    <Button type="submit" disabled={!member || !price || submit.isPending}><BadgeCheck />{submit.isPending ? "Attribution…" : price ? `Attribuer ${BigInt(price.pack.coins).toLocaleString("fr-FR")} Coins` : "Attribuer"}</Button>
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0" />Réservé au fondateur. Confirmation de sécurité requise.</p>
  </form>;
}
