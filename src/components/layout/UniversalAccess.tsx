import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { useDataMode, useOnline } from "@/hooks/useDataMode";
import { useSettings } from "@/hooks/useSettings";
import { supabase } from "@/integrations/supabase/client";
import { registerOfflineWorker } from "@/lib/app-worker";
import { liteReasonText } from "@/lib/data-saver-rules";
import { isNetworkFailure, readQueue, writeQueue, type QueuedAction } from "@/lib/offline-queue";
import { publicInteraction } from "@/lib/public-interactions.functions";
import { directionOfKey, pickNext, type Box, type Direction } from "@/lib/spatial-nav";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
/** Composants qui gèrent déjà eux-mêmes les flèches. */
const OWN_ARROWS = '[role="menu"], [role="menubar"], [role="listbox"], [role="tablist"], [role="radiogroup"], [role="slider"], [role="grid"], [role="tree"], video, audio, [contenteditable="true"]';

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

/** Barre fixe ou collante qui contient l'élément (menu du bas, en-tête), sinon null pour le contenu de la page. */
function zoneOf(el: Element, root: Element, cache: Map<Element, Element | null>): Element | null {
  const path: Element[] = [];
  let node: Element | null = el;
  let zone: Element | null = null;
  while (node && node !== root && node !== document.body) {
    const known = cache.get(node);
    if (known !== undefined) {
      zone = known;
      break;
    }
    path.push(node);
    const position = getComputedStyle(node).position;
    if (position === "fixed" || position === "sticky") {
      zone = node;
      break;
    }
    node = node.parentElement;
  }
  path.forEach((p) => cache.set(p, zone));
  return zone;
}

function arrowsBelongToField(target: Element, dir: Direction): boolean {
  if (target.closest(OWN_ARROWS)) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    const type = target.type;
    if (type === "range" || type === "number" || type === "date" || type === "time" || type === "radio") return true;
    if (type === "checkbox" || type === "button" || type === "submit" || type === "file") return false;
    // Champ de texte sur une ligne : gauche/droite déplacent le curseur, haut/bas quittent le champ.
    return dir === "left" || dir === "right";
  }
  return false;
}

function moveFocus(dir: Direction): boolean {
  const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
  const root: Element = dialogs[dialogs.length - 1] ?? document.body;
  const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body && root.contains(document.activeElement) ? document.activeElement : null;
  const all = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => {
    if (el === active || el.closest("[inert], [aria-hidden='true']")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  if (!all.length) return false;

  let target: HTMLElement | undefined;
  if (!active) {
    // Rien de sélectionné : la flèche bas ou droite prend le premier élément visible à l'écran.
    if (dir === "up" || dir === "left") return false;
    target = all.find((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight;
    });
  } else {
    const cache = new Map<Element, Element | null>();
    const zone = zoneOf(active, root, cache);
    const from = boxOf(active);
    const reach = window.innerHeight * 1.5;
    // D'abord dans la même zone (contenu de la page, ou même barre), puis vers les autres zones.
    const same = all.filter((el) => zoneOf(el, root, cache) === zone);
    let index = pickNext(from, same.map(boxOf), dir, reach);
    if (index >= 0) target = same[index];
    else {
      const others = all.filter((el) => zoneOf(el, root, cache) !== zone);
      index = pickNext(from, others.map(boxOf), dir, reach);
      if (index >= 0) target = others[index];
    }
  }
  if (!target) return false;
  target.focus({ preventScroll: true });
  const r = target.getBoundingClientRect();
  if (r.top < 64 || r.bottom > window.innerHeight - 96) target.scrollIntoView({ block: "center", inline: "nearest" });
  return true;
}

async function send(userId: string, a: QueuedAction): Promise<string | null> {
  if (a.kind === "comment") {
    try {
      await publicInteraction({ data: { kind: "post", id: a.postId, action: "comment", body: a.body, ...(a.parentId ? { parentId: a.parentId } : {}) } });
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "refus";
    }
  }
  const table = a.kind === "like" ? "post_likes" : "post_saves";
  const { error } = a.on
    ? await supabase.from(table).insert({ post_id: a.postId, user_id: userId })
    : await supabase.from(table).delete().eq("post_id", a.postId).eq("user_id", userId);
  // Déjà aimé / déjà enregistré : l'état voulu est atteint.
  if (!error || error.code === "23505") return null;
  return error.message;
}

/**
 * Accès universel : service hors ligne (site publié seulement), Mode PANU Lite, envoi des actions mises
 * en attente hors ligne et navigation aux touches directionnelles.
 */
export function UniversalAccess() {
  const { user } = useAuth();
  const online = useOnline();
  const { lite } = useDataMode();
  const { loading } = useSettings();
  const queryClient = useQueryClient();
  const flushing = useRef(false);
  const announced = useRef(false);

  useEffect(() => {
    void registerOfflineWorker().catch(() => undefined);
  }, []);

  // Mode PANU Lite : interface allégée, annoncée une fois quand elle s'active d'elle-même.
  useEffect(() => {
    document.documentElement.dataset["lite"] = lite ? "on" : "off";
    // Tant que les réglages du compte ne sont pas lus, on n'annonce rien : le membre a peut-être choisi ce mode.
    if (!lite || lite === "choice" || announced.current || (user && loading)) return;
    announced.current = true;
    toast("Mode PANU Lite activé", {
      description: `Parce que ${liteReasonText(lite)} : les vidéos ne se lancent plus seules et les animations sont coupées.`,
    });
  }, [lite, user, loading]);

  // Retour d'Internet : envoi des J'aime, enregistrements et commentaires mis en attente.
  useEffect(() => {
    if (!user || !online || flushing.current) return;
    const userId = user.id;
    const queue = readQueue(userId);
    if (!queue.length) return;
    flushing.current = true;
    void (async () => {
      let sent = 0;
      let refused = 0;
      const left = [...queue];
      while (left.length) {
        const next = left[0];
        if (!next) break;
        const failure = await send(userId, next);
        if (failure && isNetworkFailure(failure, navigator.onLine)) break;
        left.shift();
        if (failure) refused += 1;
        else sent += 1;
      }
      // Ce qui a été ajouté pendant l'envoi est conservé.
      const added = readQueue(userId).filter((a) => !queue.some((q) => q.at === a.at && q.kind === a.kind && q.postId === a.postId));
      writeQueue(userId, [...left, ...added]);
      flushing.current = false;
      if (sent) {
        toast.success(sent === 1 ? "Votre action hors ligne a été envoyée." : `Vos ${sent} actions hors ligne ont été envoyées.`);
        void queryClient.invalidateQueries({ queryKey: ["posts"] });
        void queryClient.invalidateQueries({ queryKey: ["comments"] });
      }
      if (refused) toast.error(refused === 1 ? "Une action hors ligne n'a pas pu être envoyée." : `${refused} actions hors ligne n'ont pas pu être envoyées.`);
    })();
  }, [user, online, queryClient]);

  // Flèches : passer d'un élément activable au suivant ; sans élément dans la direction, la page défile comme d'habitude.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const dir = directionOfKey(event.key);
      if (!dir) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && arrowsBelongToField(target, dir)) return;
      if (moveFocus(dir)) event.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}
