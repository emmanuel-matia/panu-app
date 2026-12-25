import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Copy, History, Loader2, Paperclip, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { DictationButton, ListenButton } from "@/components/ai/AssistantVoice";
import {
  deleteAssistantConversation,
  getAssistantMessages,
  listAssistantConversations,
  renameAssistantConversation,
  sendAssistantMessage,
} from "@/lib/assistant.functions";
import { ASSISTANT_CONTEXT_INFO, ASSISTANT_MESSAGE_MAX, attachmentProblem, type AssistantContext } from "@/lib/assistant-rules";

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

/**
 * Conversation avec PANU Assistant IA, partagée par la page plein écran et la fenêtre flottante.
 * `context` est la rubrique de PANU où se trouve le membre ; rien n'est envoyé sans appui sur Envoyer.
 */
export function AssistantChat({
  conversationId,
  onConversation,
  initialText,
  context,
  layout,
}: {
  conversationId: string | undefined;
  onConversation: (id: string | undefined) => void;
  initialText?: string | undefined;
  context: AssistantContext;
  layout: "page" | "panel";
}) {
  const queryClient = useQueryClient();
  const list = useServerFn(listAssistantConversations);
  const read = useServerFn(getAssistantMessages);
  const send = useServerFn(sendAssistantMessage);
  const remove = useServerFn(deleteAssistantConversation);
  const retitle = useServerFn(renameAssistantConversation);

  const [text, setText] = useState(() => (initialText ?? "").slice(0, ASSISTANT_MESSAGE_MAX));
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
      send({ data: { message: v.message, context, ...(conversationId ? { conversationId } : {}), ...(v.attachment ? { attachment: v.attachment } : {}) } }),
    onMutate: (v) => { setWaiting(v.message); setError(null); },
    onSuccess: async (r) => {
      setText("");
      setAttachment(null);
      await queryClient.invalidateQueries({ queryKey: ["assistant"] });
      if (r.conversationId !== conversationId) onConversation(r.conversationId);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "L'assistant n'a pas pu répondre. Réessayez."),
    onSettled: () => setWaiting(null),
  });
  const erase = useMutation({
    mutationFn: (id: string) => remove({ data: { conversationId: id } }),
    onSuccess: async (_, id) => {
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      if (id === conversationId) onConversation(undefined);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Suppression impossible."),
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; title: string }) => retitle({ data: { conversationId: v.id, title: v.title } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] }),
    onError: (e) => setError(e instanceof Error ? e.message : "Le nom n'a pas pu être enregistré."),
  });

  const shown = conversationId ? (messages.data ?? []) : [];
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [shown.length, waiting]);
  const info = ASSISTANT_CONTEXT_INFO[context];
  const panel = layout === "panel";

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

  const toolbar = (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <p className="min-w-0 truncate text-xs text-muted-foreground">{context === "general" ? "Gratuit · sans crédits" : `Aide pour : ${info.label} · gratuit`}</p>
      <div className="flex gap-2">
        <button type="button" className={iconBtn} aria-label="Mes conversations" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}><History className="size-5" /></button>
        <button type="button" className={iconBtn} aria-label="Nouvelle conversation" onClick={() => { setShowHistory(false); setError(null); onConversation(undefined); }}><Plus className="size-5" /></button>
      </div>
    </div>
  );

  return (
    <div className={panel ? "flex min-h-0 flex-1 flex-col" : "space-y-4 px-4 py-4"}>
      <div className={panel ? "min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 py-3" : "space-y-4"}>
        {toolbar}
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
                      onClick={() => { setShowHistory(false); onConversation(c.id); }}>
                      <span className="block truncate">{c.title}</span>
                      <span className="block text-xs text-muted-foreground">{new Date(c.updatedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
                    </button>
                    <span className="flex gap-1.5">
                    <button type="button" className={iconBtn} aria-label={`Renommer la conversation ${c.title}`} disabled={rename.isPending}
                      onClick={() => { const title = window.prompt("Nouveau nom de la conversation", c.title)?.trim(); if (title && title !== c.title) rename.mutate({ id: c.id, title: title.slice(0, 80) }); }}><Pencil className="size-4" /></button>
                    <button type="button" className={iconBtn} aria-label={`Supprimer la conversation ${c.title}`} disabled={erase.isPending}
                      onClick={() => { if (window.confirm("Supprimer cette conversation et ses messages ?")) erase.mutate(c.id); }}><Trash2 className="size-4" /></button>
                    </span>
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
                Posez une question, demandez une explication, faites corriger un texte ou préparez vos TFC, TP, exercices, projets et recherches. Vous pouvez joindre une photo ou un PDF à analyser. Vos conversations sont gardées pour les reprendre plus tard.{context === "general" ? "" : ` Vous êtes dans ${info.label} : je peux vous y accompagner.`}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {info.suggestions.map((s) => (
                <button key={s} type="button" className="rounded-xl border border-border bg-surface px-3 py-3 text-left text-sm text-foreground hover:bg-muted" onClick={() => setText(s)}>{s}</button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">Vos questions, la dictée au micro et l'écoute des réponses sont gratuites : elles ne touchent pas à vos crédits IA, réservés aux créations du Studio IA. L'assistant ne publie et n'envoie rien à votre place, et il peut se tromper : vérifiez les informations importantes avant de les utiliser.</p>
          </section>
        ) : (
          <ol className="space-y-3" aria-live="polite">
            {messages.isPending && conversationId ? <li className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></li> : null}
            {shown.map((m) => (
              <li key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "bg-brand text-primary-foreground" : "border border-border bg-surface text-foreground"}`}>
                  {m.attachmentName ? <p className="mb-1 flex items-center gap-1 text-xs opacity-80"><Paperclip className="size-3 shrink-0" /><span className="min-w-0 truncate">{m.attachmentName}</span></p> : null}
                  <p className="break-words whitespace-pre-wrap">{m.content}</p>
                  {m.role === "assistant" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground hover:bg-muted"
                        onClick={() => void navigator.clipboard.writeText(m.content).then(() => toast.success("Réponse copiée."), () => setError("La copie n'a pas fonctionné."))}><Copy className="size-3.5" /> Copier</button>
                      <ListenButton messageId={m.id} reply={m.content} onError={setError} />
                    </div>
                  ) : null}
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

      </div>
        <form
          className={panel ? "shrink-0 space-y-2 border-t border-border bg-background p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" : "sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] space-y-2 rounded-2xl border border-border bg-background p-2 shadow-lg"}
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
  );
}
