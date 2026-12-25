import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { Loader2, Maximize2, Sparkles, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent } from "react";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { ASSISTANT_CONTEXT_INFO, assistantPlacement } from "@/lib/assistant-rules";
import { readAssistantSession, saveAssistantSession } from "@/lib/assistant-session";

// La conversation n'est téléchargée qu'à la première ouverture : rien de plus à charger sur les pages.
const AssistantChat = lazy(() => import("./AssistantChat").then((m) => ({ default: m.AssistantChat })));

type Spot = { side: "left" | "right"; bottom: number };
const SPOT_KEY = "panu-assistant-spot";

/** Garde le bouton entre l'en-tête et la barre du bas, quelle que soit la taille de l'écran. */
function clampBottom(bottom: number): number {
  return Math.round(Math.min(Math.max(bottom, 104), Math.max(104, window.innerHeight - 140)));
}

function readSpot(): Spot {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SPOT_KEY) ?? "null") as Partial<Spot> | null;
    if (saved && (saved.side === "left" || saved.side === "right") && typeof saved.bottom === "number") return { side: saved.side, bottom: clampBottom(saved.bottom) };
  } catch {
    /* emplacement par défaut */
  }
  return { side: "right", bottom: clampBottom(window.innerHeight * 0.6) };
}

/**
 * Accès permanent à PANU Assistant IA : un bouton flottant, déplaçable, qui ouvre la conversation par-dessus la page.
 * Réservé aux membres connectés ; absent des écrans plein écran et quand le fondateur a fermé l'assistant.
 */
export function AssistantLauncher() {
  const { user } = useAuth();
  const location = useRouterState({ select: (s) => s.location });
  const tab = (location.search as Record<string, unknown>)["onglet"];
  const { visible, context } = assistantPlacement(location.pathname, typeof tab === "string" ? tab : undefined);
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [spot, setSpot] = useState<Spot | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const userId = user?.id;

  const status = useQuery({
    queryKey: ["assistant", "status"],
    enabled: Boolean(userId),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("assistant_status");
      if (error) throw error;
      return (data as { enabled?: boolean } | null)?.enabled !== false;
    },
  });

  useEffect(() => setSpot(readSpot()), []);
  useEffect(() => {
    if (!visible) setOpen(false);
  }, [visible]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!userId || !visible || !spot || status.data === false) return null;

  function openPanel() {
    if (!userId) return;
    setConversationId(readAssistantSession(userId));
    setOpen(true);
  }
  function choose(id: string | undefined) {
    if (!userId) return;
    setConversationId(id);
    saveAssistantSession(userId, id);
  }
  function onPointerDown(e: PointerEvent<HTMLButtonElement>) {
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 10) return;
    d.moved = true;
    setSpot({ side: e.clientX < window.innerWidth / 2 ? "left" : "right", bottom: clampBottom(window.innerHeight - e.clientY - 24) });
  }
  function onPointerUp() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      openPanel();
      return;
    }
    try {
      window.localStorage.setItem(SPOT_KEY, JSON.stringify(spot));
    } catch {
      /* l'emplacement ne sera pas retenu */
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Ouvrir PANU Assistant IA"
        title="PANU Assistant IA — maintenez et glissez pour déplacer"
        style={{ bottom: spot.bottom, [spot.side]: 10 }}
        className="fixed z-30 flex size-12 touch-none items-center justify-center rounded-full bg-brand text-primary-foreground shadow-glow ring-2 ring-background/70 transition-transform select-none active:scale-95"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPanel();
          }
        }}
      >
        <Sparkles className="size-5" />
        <span className="absolute -bottom-1 rounded-full bg-background px-1.5 text-[0.5625rem] leading-4 font-bold text-foreground ring-1 ring-border">IA</span>
      </button>
    );
  }

  const iconBtn = "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted";
  return (
    <section
      role="dialog"
      aria-label="PANU Assistant IA"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[80dvh] flex-col overflow-hidden rounded-t-3xl border border-border bg-background shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-24 sm:h-[min(40rem,calc(100dvh-8rem))] sm:w-[26rem] sm:rounded-3xl"
    >
      <header className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 py-2">
        <span className="flex size-9 items-center justify-center rounded-full bg-brand text-primary-foreground"><Sparkles className="size-4" /></span>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-foreground">PANU Assistant IA</h2>
          <p className="truncate text-xs text-muted-foreground">{context === "general" ? "Posez votre question" : `Vous êtes dans ${ASSISTANT_CONTEXT_INFO[context].label}`}</p>
        </div>
        <div className="flex">
          <Link to="/assistant" search={conversationId ? { c: conversationId } : {}} className={iconBtn} aria-label="Ouvrir en plein écran"><Maximize2 className="size-4" /></Link>
          <button type="button" className={iconBtn} aria-label="Fermer l'assistant" onClick={() => setOpen(false)}><X className="size-5" /></button>
        </div>
      </header>
      <Suspense fallback={<div className="flex flex-1 items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}>
        <AssistantChat key={conversationId ?? "nouvelle"} layout="panel" context={context} conversationId={conversationId} onConversation={choose} />
      </Suspense>
    </section>
  );
}
