import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";

import { AssistantChat } from "@/components/ai/AssistantChat";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/hooks/useAuth";
import { saveAssistantSession } from "@/lib/assistant-session";

export const Route = createFileRoute("/_authenticated/assistant")({
  // `q` pré-remplit la question (jamais envoyée automatiquement).
  validateSearch: z.object({ c: z.string().optional(), q: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "PANU Assistant IA" },
      { name: "description", content: "Posez vos questions, préparez vos documents, TFC, TP, exercices et recherches avec l'Assistant IA de PANU." },
      { property: "og:title", content: "PANU Assistant IA" },
      { property: "og:description", content: "Questions, rédaction, documents et travaux universitaires avec l'Assistant IA de PANU." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AssistantPage,
});

function AssistantPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user } = useAuth();
  const conversationId = search.c && /^[0-9a-f-]{36}$/i.test(search.c) ? search.c : undefined;
  // La fenêtre flottante rouvre la dernière conversation consultée ici.
  useEffect(() => {
    if (user && conversationId) saveAssistantSession(user.id, conversationId);
  }, [user, conversationId]);

  return (
    <AppShell title="PANU Assistant IA" subtitle="Questions, rédaction, documents et aide dans PANU">
      <AssistantChat
        key={conversationId ?? "nouvelle"}
        layout="page"
        context="general"
        conversationId={conversationId}
        initialText={search.q}
        onConversation={(id) => {
          if (user && !id) saveAssistantSession(user.id, undefined);
          void navigate({ to: ".", search: id ? { c: id } : {}, replace: Boolean(id) && !conversationId });
        }}
      />
    </AppShell>
  );
}
