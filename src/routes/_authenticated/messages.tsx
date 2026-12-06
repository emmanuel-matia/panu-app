import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, MessageCircle, Phone, Send, Video } from "lucide-react";
import { toast } from "sonner";
import { VoiceRecorder } from "@/features/communication/VoiceRecorder";
import { listPresence, listVoices, startCall } from "@/lib/communication.functions";
import { presenceLabel } from "@/lib/communication-rules";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/common/EmptyState";
import { AppShell } from "@/components/layout/AppShell";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { timeAgo } from "@/components/video/time";
import { useAuth } from "@/hooks/useAuth";
import { listDirectConversations, listDirectMessages, sendDirectMessage } from "@/lib/messages.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/messages")({
  validateSearch: (search: Record<string, unknown>): { conversation?: string } => ({
    ...(typeof search["conversation"] === "string" && /^[0-9a-f-]{36}$/i.test(search["conversation"]) ? { conversation: search["conversation"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Messages — PANU" },
      { name: "description", content: "Vos conversations privées sur PANU, dans un espace sécurisé." },
      { property: "og:title", content: "Messages — PANU" },
      { property: "og:description", content: "Vos conversations privées sur PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MessagesPage,
});

function MessagesPage() {
  const { user } = useAuth();
  const { conversation } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchConversations = useServerFn(listDirectConversations);
  const fetchMessages = useServerFn(listDirectMessages);
  const sendMessage = useServerFn(sendDirectMessage);
  const fetchPresence = useServerFn(listPresence);
  const fetchVoices = useServerFn(listVoices);
  const call = useServerFn(startCall);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conversations = useQuery({ queryKey: ["direct-conversations", user?.id], queryFn: () => fetchConversations() });
  const selected = conversations.data?.find((item) => item.conversationId === conversation) ?? null;
  const messages = useQuery({
    queryKey: ["direct-messages", conversation],
    queryFn: () => fetchMessages({ data: { conversationId: conversation! } }),
    enabled: Boolean(conversation && selected),
  });

  const presence = useQuery({ queryKey: ["direct-presence", user?.id], queryFn: () => fetchPresence(), refetchInterval: 60_000 });
  const voices = useQuery({ queryKey: ["direct-voices", conversation], queryFn: () => fetchVoices({ data: { id: conversation! } }), enabled: Boolean(conversation && selected) });
  const voiceById = new Map((voices.data ?? []).map((v) => [v.id, v]));
  const status = (id: string) => { const p = presence.data?.find((x) => x.id === id); return presenceLabel(p?.online ?? false, p?.lastSeen ?? null, Date.now()); };
  async function ring(kind: "audio" | "video") {
    if (!selected) return;
    try { await call({ data: { recipient: selected.id, kind } }); await queryClient.invalidateQueries({ queryKey: ["private-calls"] }); }
    catch (cause) { toast.error(cause instanceof Error ? cause.message : "Appel impossible"); }
  }

  useEffect(() => {
    if (messages.data) void queryClient.invalidateQueries({ queryKey: ["direct-conversations"] });
  }, [messages.data, queryClient]);

  async function submit() {
    const text = body.trim();
    if (!selected || !text || sending) return;
    setSending(true); setError(null);
    try {
      await sendMessage({ data: { recipientId: selected.id, body: text } });
      setBody("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["direct-messages", selected.conversationId] }),
        queryClient.invalidateQueries({ queryKey: ["direct-conversations"] }),
      ]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Message non envoyé."); }
    finally { setSending(false); }
  }

  return (
    <AppShell title="Messages" subtitle={selected ? `${selected.displayName} · ${status(selected.id)}` : "Conversations privées"} headerAction={selected ? <div className="flex gap-1"><button type="button" aria-label="Appel audio" onClick={() => void ring("audio")} className="flex size-9 items-center justify-center rounded-full border border-border"><Phone className="size-4" /></button><button type="button" aria-label="Appel vidéo" onClick={() => void ring("video")} className="flex size-9 items-center justify-center rounded-full border border-border"><Video className="size-4" /></button><button type="button" aria-label="Retour aux conversations" onClick={() => void navigate({ to: "/messages", search: {} })} className="flex size-9 items-center justify-center rounded-full border border-border"><ArrowLeft className="size-4" /></button></div> : undefined}>
      {!conversation ? (
        <section className="px-3 py-3">
          {conversations.isPending ? <Loader2 className="mx-auto my-16 size-6 animate-spin text-muted-foreground" /> : conversations.isError ? <p role="alert" className="px-4 py-12 text-center text-sm text-destructive">{conversations.error.message}</p> : conversations.data?.length ? (
            <ul className="space-y-1">{conversations.data.map((item) => <li key={item.conversationId}>
              <button type="button" onClick={() => void navigate({ to: "/messages", search: { conversation: item.conversationId } })} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-2 py-3 text-left hover:bg-muted">
                <span className="relative"><ProfileAvatar url={item.avatarUrl} alt="" size="sm" />{item.online ? <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background bg-communication" aria-label="En ligne" /> : null}</span>
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{item.displayName}</span><span className="block truncate text-xs text-muted-foreground">{item.lastPostId ? "Publication partagée" : item.lastBody ?? "Commencez la conversation"}</span></span>
                <span className="flex flex-col items-end gap-1 text-[0.6875rem] text-muted-foreground">{item.lastAt ? timeAgo(item.lastAt) : null}{item.unreadCount ? <span className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 font-bold text-primary-foreground">{item.unreadCount}</span> : null}</span>
              </button>
            </li>)}</ul>
          ) : <EmptyState icon={MessageCircle} title="Aucune conversation" description="Partagez une vidéo avec un compte que vous suivez : votre conversation privée apparaîtra ici." />}
        </section>
      ) : !selected ? (
        <p className="px-4 py-16 text-center text-sm text-muted-foreground">{conversations.isPending ? "Ouverture…" : "Conversation introuvable ou non autorisée."}</p>
      ) : (
        <section className="flex h-[calc(100dvh-12rem)] min-h-96 flex-col">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.isPending ? <Loader2 className="mx-auto my-12 size-6 animate-spin text-muted-foreground" /> : messages.isError ? <p role="alert" className="text-center text-sm text-destructive">{messages.error.message}</p> : messages.data?.map((message) => {
              const mine = message.senderId === user?.id;
              return <div key={message.id} className={cn("max-w-[85%] space-y-1", mine && "ml-auto")}>
                <div className={cn("rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words", mine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
                  {voiceById.get(message.id) ? (voiceById.get(message.id)?.url ? <audio controls preload="metadata" src={voiceById.get(message.id)?.url ?? undefined} className="h-10 max-w-full" /> : <p>Audio indisponible</p>) : <p>{message.body}</p>}
                  {message.postId ? <Link to="/p/$postId" params={{ postId: message.postId }} className={cn("mt-2 block rounded-lg border border-current/20 px-3 py-2 text-xs font-semibold underline", mine ? "text-primary-foreground" : "text-foreground")}>Voir la publication partagée</Link> : null}
                </div>
                <p className={cn("text-[0.625rem] text-muted-foreground", mine && "text-right")}>{timeAgo(message.createdAt)}</p>
              </div>;
            })}
          </div>
          <div className="shrink-0 border-t border-border p-3">
            <VoiceRecorder recipient={selected.id} />
            {error ? <p role="alert" className="mb-2 text-xs text-destructive">{error}</p> : null}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <textarea aria-label="Votre message" rows={2} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(); } }} placeholder="Votre message…" className="min-w-0 resize-none rounded-2xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" />
              <button type="button" aria-label="Envoyer le message" disabled={!body.trim() || sending} onClick={() => void submit()} className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50">{sending ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}</button>
            </div>
          </div>
        </section>
      )}
    </AppShell>
  );
}
