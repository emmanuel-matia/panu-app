/**
 * Navigation aux touches directionnelles (module pur, testé dans spatial-nav.test.ts).
 * À partir de l'élément actif, choisit l'élément activable le plus proche dans la direction demandée.
 */
export type Direction = "up" | "down" | "left" | "right";
export type Box = { left: number; top: number; right: number; bottom: number };

/** Touches fléchées, y compris les anciens noms utilisés par certains téléphones à touches. */
export function directionOfKey(key: string): Direction | null {
  if (key === "ArrowUp" || key === "Up") return "up";
  if (key === "ArrowDown" || key === "Down") return "down";
  if (key === "ArrowLeft" || key === "Left") return "left";
  if (key === "ArrowRight" || key === "Right") return "right";
  return null;
}

function gap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  if (bStart > aEnd) return bStart - aEnd;
  if (aStart > bEnd) return aStart - bEnd;
  return 0;
}

/**
 * Indice du meilleur candidat dans la direction, ou -1. Un candidat doit commencer au-delà du milieu de
 * l'élément actif ; à distance égale, celui qui est aligné avec l'élément actif l'emporte.
 */
export function pickNext(from: Box, candidates: Box[], dir: Direction, maxDistance = Infinity): number {
  const vertical = dir === "up" || dir === "down";
  const midX = (from.left + from.right) / 2;
  const midY = (from.top + from.bottom) / 2;
  let best = -1;
  let bestScore = Infinity;
  candidates.forEach((c, i) => {
    const cx = (c.left + c.right) / 2;
    const cy = (c.top + c.bottom) / 2;
    let main: number;
    if (dir === "down") main = cy > midY && c.top >= midY ? Math.max(0, c.top - from.bottom) : -1;
    else if (dir === "up") main = cy < midY && c.bottom <= midY ? Math.max(0, from.top - c.bottom) : -1;
    else if (dir === "right") main = cx > midX && c.left >= midX ? Math.max(0, c.left - from.right) : -1;
    else main = cx < midX && c.right <= midX ? Math.max(0, from.left - c.right) : -1;
    if (main < 0 || main > maxDistance) return;
    const cross = vertical ? gap(from.left, from.right, c.left, c.right) : gap(from.top, from.bottom, c.top, c.bottom);
    const score = main + cross * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}
