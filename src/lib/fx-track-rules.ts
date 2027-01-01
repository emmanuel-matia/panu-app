/** Calculs purs du suivi : repères du visage à partir des points MediaPipe, repères du corps à partir du masque. */
import type { FxBody, FxFace, Pt } from "./fx-render";

const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

/** Repères du visage en pixels ; null si les points indispensables manquent. */
export function faceFromLandmarks(lm: readonly { x: number; y: number }[], W: number, H: number): FxFace | null {
  const P = (i: number): Pt | null => { const p = lm[i]; return p ? { x: p.x * W, y: p.y * H } : null; };
  const a = P(33), b = P(263), up = P(13), low = P(14), nose = P(1), top = P(10), chin = P(152), c1 = P(50), c2 = P(280);
  if (!a || !b || !up || !low || !nose || !top || !chin || !c1 || !c2) return null;
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  const mid = (i: number, j: number, fallback: Pt): Pt => { const p = P(i), q = P(j); return p && q ? { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } : fallback; };
  const e1 = mid(33, 133, a), e2 = mid(263, 362, b);
  const [eyeL, eyeR] = e1.x <= e2.x ? [e1, e2] : [e2, e1];
  const span = Math.hypot(r.x - l.x, r.y - l.y);
  if (span < 4) return null;
  const pts = (ids: number[]) => ids.map(P).filter((p): p is Pt => p !== null);
  const [cheekL, cheekR] = c1.x <= c2.x ? [c1, c2] : [c2, c1];
  return {
    eyeL, eyeR, cx: (l.x + r.x) / 2, cy: (l.y + r.y) / 2, span, angle: Math.atan2(r.y - l.y, r.x - l.x),
    lips: pts(LIPS), oval: pts(OVAL), mouth: { x: (up.x + low.x) / 2, y: (up.y + low.y) / 2 },
    mouthOpen: Math.min(1, Math.hypot(low.x - up.x, low.y - up.y) / (span * 0.45)),
    nose, cheekL, cheekR, top, chin,
  };
}

/** Cadre, tête et épaules de la personne dans un masque de confiance (0…1) ; null s'il n'y a personne. */
export function bodyMarks(data: ArrayLike<number>, w: number, h: number, W: number, H: number): Omit<FxBody, "person" | "mask"> | null {
  const rows: ([number, number] | null)[] = [];
  let minX = w, maxX = -1, minY = h, maxY = -1, count = 0, widest = 0;
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) {
      if ((data[y * w + x] ?? 0) > 0.5) { if (a < 0) a = x; b = x; count++; }
    }
    rows.push(a < 0 ? null : [a, b]);
    if (a >= 0) {
      minX = Math.min(minX, a); maxX = Math.max(maxX, b); minY = Math.min(minY, y); maxY = y;
      widest = Math.max(widest, b - a + 1);
    }
  }
  if (maxX < 0 || count < w * h * 0.01) return null;
  const sx = W / w, sy = H / h;
  // Les épaules : première ligne nettement plus large que la tête.
  let shoulderRow = minY;
  for (let y = minY; y <= maxY; y++) {
    const r = rows[y];
    if (r && r[1] - r[0] + 1 >= widest * 0.62) { shoulderRow = y; break; }
  }
  let headW = 0, headMid = 0, n = 0;
  const headEnd = minY + Math.max(1, Math.round((shoulderRow - minY) * 0.7));
  for (let y = minY; y <= headEnd; y++) {
    const r = rows[y];
    if (!r) continue;
    headW = Math.max(headW, r[1] - r[0] + 1);
    headMid += (r[0] + r[1] + 1) / 2;
    n++;
  }
  const sr = rows[shoulderRow] ?? [minX, maxX];
  return {
    box: { x: minX * sx, y: minY * sy, w: (maxX - minX + 1) * sx, h: (maxY - minY + 1) * sy },
    head: { x: (n ? headMid / n : (minX + maxX + 1) / 2) * sx, y: minY * sy, w: Math.max(1, headW) * sx },
    shoulder: { x: ((sr[0] + sr[1] + 1) / 2) * sx, y: shoulderRow * sy, w: (sr[1] - sr[0] + 1) * sx },
  };
}

/** Caméra en direct : délai (ms) avant de refaire une analyse qui a coûté `cost` ms. L'analyse n'occupe ainsi jamais
 * plus d'un tiers du temps, et les repères ne datent jamais de plus d'un quart de seconde. */
export function liveInterval(cost: number): number {
  if (!Number.isFinite(cost) || cost <= 0) return 0;
  return Math.min(250, cost * 3);
}
/** Taille de l'image réduite analysée en direct (grand côté de 320 px au plus, proportions gardées). */
export function liveProbeSize(W: number, H: number): { w: number; h: number } {
  if (!(W > 0 && H > 0)) return { w: 1, h: 1 };
  const k = Math.min(1, 320 / Math.max(W, H));
  return { w: Math.max(1, Math.round(W * k)), h: Math.max(1, Math.round(H * k)) };
}
