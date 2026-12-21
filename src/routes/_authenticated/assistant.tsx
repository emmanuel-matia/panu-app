import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bot, History, Loader2, Paperclip, Plus, Send, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";

import { DictationButton, ListenButton } from "@/components/ai/AssistantVoice";
import { CreditsBadge } from "@/components/ai/CreditsBadge";
import { AppShell } from "@/components/layout/AppShell";
import {
  deleteAssistantConversation,
  getAssistantMessages,
  listAssistantConversations,
  sendAssistantMessage,
} from "@/lib/assistant.functions";
import { ASSISTANT_MESSAGE_MAX, attachmentProblem } from "@/lib/assistant-rules";

export const Route = createFileRoute("/_authenticated/assistant")({
  // `q` pré-remplit la question (jamais envoyée automatiquement : aucun crédit dépensé sans appui sur Envoyer).
  validateSearch: z.object({ c: z.string().optional(), q: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Assistant IA — PANU" },
      { name: "description", content: "Posez vos questions, préparez vos documents, TFC, TP, exercices et recherches avec l'Assistant IA de PANU." },
      { property: "og:title", content: "Assistant IA — PANU" },
      { property: "og:description", content: "Questions, rédaction, documents et travaux universitaires avec l'Assistant IA de PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AssistantPage,
});

const SUGGESTIONS = [
  "Aide-moi à construire le plan de mon TFC",
  "Explique-moi cet exercice étape par étape",
  "Corrige et améliore ce texte",
  "Rédige une lettre de motivation",
];

type Pending = { name: string; mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; data: string };

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Réduit une photo avant l'envoi (1 600 px au plus) pour rester légère sur une connexion lente. */
async function shrinkImage(file: File): Promise<Pending> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Cette image ne peut pas être lue.");
  return { name: file.name, mime: "image/jpeg", data: toBase64(await blob.arrayBuffer()) };
}

function AssistantPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const list = useServerFn(listAssistantConversations);
  const read = useServerFn(getAssistantMessages);
  const send = useServerFn(sendAssistantMessage);
  const remove = useServerFn(deleteAssistantConversation);

  const conversationId = search.c && /^[0-9a-f-]{36}$/i.test(search.c) ? search.c : undefined;
  const [text, setText] = useState(() => (search.q ?? "").slice(0, ASSISTANT_MESSAGE_MAX));
  const [attachment, setAttachment] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const conversations = useQuery({ queryKey: ["assistant", "conversations"], queryFn: () => list() });
  const messages = useQuery({
    queryKey: ["assistant", "messages", conversationId],
    enabled: Boolean(conversationId),
    queryFn: () => read({ data: { conversationId: conversationId as string } }),
  });

  const ask = useMutation({
    mutationFn: (v: { message: string; attachment: Pending | null }) =>
      send({ data: { message: v.message, ...(conversationId ? { conversationId } : {}), ...(v.attachment ? { attachment: v.attachment } : {}) } }),
    onMutate: (v) => { setWaiting(v.message); setError(null); },
    onSuccess: async (r) => {
      setText("");
      setAttachment(null);
      await queryClient.invalidateQueries({ queryKey: ["assistant"] });
      if (r.conversationId !== conversationId) await navigate({ to: ".", search: { c: r.conversationId }, replace: true });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "L'assistant n'a pas pu répondre. Réessayez."),
    onSettled: () => { setWaiting(null); void queryClient.invalidateQueries({ queryKey: ["credits"] }); },
  });
  const erase = useMutation({
    mutationFn: (id: string) => remove({ data: { conversationId: id } }),
    onSuccess: async (_, id) => {
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      if (id === conversationId) await navigate({ to: ".", search: {}, replace: true });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Suppression impossible."),
  });

  const shown = conversationId ? (messages.data ?? []) : [];
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [shown.length, waiting]);

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const problem = attachmentProblem(file.type, file.type === "application/pdf" ? file.size : 0);
      if (problem) { setError(problem); return; }
      setAttachment(
        file.type === "application/pdf"
          ? { name: file.name, mime: "application/pdf", data: toBase64(await file.arrayBuffer()) }
          : await shrinkImage(file),
      );
    } catch {
      setError("Ce fichier ne peut pas être lu.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function submit(value = text) {
    const message = value.trim();
    if (!message || ask.isPending) return;
    ask.mutate({ message, attachment });
  }

  const iconBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-foreground hover:bg-muted disabled:opacity-50";

  return (
    <AppShell
      title="Assistant IA"
      subtitle="Questions, rédaction, documents et travaux"
      headerAction={
        <div className="flex gap-2">
          <button type="button" className={iconBtn} aria-label="Mes conversations" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}><History className="size-5" /></button>
          <button type="button" className={iconBtn} aria-label="Nouvelle conversation" onClick={() => { setShowHistory(false); void navigate({ to: ".", search: {} }); }}><Plus className="size-5" /></button>
        </div>
      }
    >
      <div className="space-y-4 px-4 py-4">
        {showHistory ? (
          <section aria-label="Mes conversations" className="rounded-2xl border border-border bg-surface p-3">
            <h2 className="text-sm font-semibold text-foreground">Mes conversations</h2>
            {conversations.isPending ? (
              <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
            ) : conversations.isError ? (
              <p className="mt-2 text-sm text-destructive">Conversations indisponibles pour l'instant.</p>
            ) : conversations.data.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Aucune conversation enregistrée.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {conversations.data.map((c) => (
                  <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5">
                    <button type="button" className={`min-w-0 py-2 text-left text-sm ${c.id === conversationId ? "font-semibold text-accent" : "text-foreground"}`}
                      onClick={() => { setShowHistory(false); void navigate({ to: ".", search: { c: c.id } }); }}>
                      <span className="block truncate">{c.title}</span>
                      <span className="block text-xs text-muted-foreground">{new Date(c.updatedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
                    </button>
                    <button type="button" className={iconBtn} aria-label={`Supprimer la conversation ${c.title}`} disabled={erase.isPending}
                      onClick={() => { if (window.confirm("Supprimer cette conversation et ses messages ?")) erase.mutate(c.id); }}><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {shown.length === 0 && !waiting ? (
          <section className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface-gradient p-4">
              <p className="flex items-center gap-2 text-base font-semibold text-foreground"><Bot className="size-5 text-accent" /> Comment puis-je vous aider ?</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Posez une question, demandez une explication, faites corriger un texte ou préparez vos TFC, TP, exercices, projets et recherches. Vous pouvez joindre une photo ou un PDF à analyser. Vos conversations sont gardées pour les reprendre plus tard.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="rounded-xl border border-border bg-surface px-3 py-3 text-left text-sm text-foreground hover:bg-muted" onClick={() => setText(s)}>{s}</button>
              ))}
            </div>
            <CreditsBadge />
            <p className="text-xs leading-relaxed text-muted-foreground">Chaque réponse coûte 1 crédit, la dictée au micro 1 crédit et l'écoute d'une réponse 2 crédits ; aucun crédit n'est retenu si l'assistant ne répond pas. L'assistant peut se tromper : vérifiez les informations importantes et les sources avant de les utiliser.</p>
          </section>
        ) : (
          <ol className="space-y-3" aria-live="polite">
            {messages.isPending && conversationId ? <li className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></li> : null}
            {shown.map((m) => (
              <li key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "bg-brand text-primary-foreground" : "border border-border bg-surface text-foreground"}`}>
                  {m.attachmentName ? <p className="mb-1 flex items-center gap-1 text-xs opacity-80"><Paperclip className="size-3 shrink-0" /><span className="min-w-0 truncate">{m.attachmentName}</span></p> : null}
                  <p className="break-words whitespace-pre-wrap">{m.content}</p>
                  {m.role === "assistant" ? <ListenButton reply={m.content} onError={setError} /> : null}
                </div>
              </li>
            ))}
            {waiting ? (
              <>
                <li className="flex justify-end"><div className="max-w-[88%] rounded-2xl bg-brand px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground"><p className="break-words whitespace-pre-wrap">{waiting}</p></div></li>
                <li className="flex justify-start"><div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> L'assistant réfléchit…</div></li>
              </>
            ) : null}
          </ol>
        )}
        <div ref={end} />

        {error ? <p role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

        <form
          className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] space-y-2 rounded-2xl border border-border bg-background p-2 shadow-lg"
          onSubmit={(e) => { e.preventDefault(); submit(); }}
        >
          {attachment ? (
            <p className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-muted px-3 py-1.5 text-xs text-foreground">
              <span className="flex min-w-0 items-center gap-1"><Paperclip className="size-3 shrink-0" /><span className="truncate">{attachment.name}</span></span>
              <button type="button" aria-label="Retirer la pièce jointe" onClick={() => setAttachment(null)}><X className="size-4" /></button>
            </p>
          ) : null}
          <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-end gap-1.5">
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => void pickFile(e.target.files?.[0])} />
            <button type="button" className={iconBtn} aria-label="Joindre une photo ou un PDF" disabled={ask.isPending} onClick={() => fileInput.current?.click()}><Paperclip className="size-5" /></button>
            <DictationButton
              className={iconBtn}
              disabled={ask.isPending}
              onError={setError}
              onText={(spoken) => setText((current) => `${current}${current.trim() ? " " : ""}${spoken}`.slice(0, ASSISTANT_MESSAGE_MAX))}
            />
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
              rows={text.length > 80 || text.includes("\n") ? 4 : 1}
              maxLength={ASSISTANT_MESSAGE_MAX}
              disabled={ask.isPending}
              aria-label="Votre question"
              placeholder="Écrivez votre question…"
              className="min-h-11 w-full resize-none rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            />
            <button type="submit" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-primary-foreground disabled:opacity-50" aria-label="Envoyer" disabled={ask.isPending || !text.trim()}>
              {ask.isPending ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
