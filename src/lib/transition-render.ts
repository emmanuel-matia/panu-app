/** Rendu des transitions composées (navigateur) : chacune reçoit l'image de fin de la séquence précédente et l'image
 * entière de la nouvelle séquence, et les compose sur le canvas du moteur — donc à l'aperçu comme à l'export. */
import { easeValue } from "./effect-engine";
import { cubeFaces, dirVector, dissolveAlpha, flipFace, smooth, transitionAmount, transitionDir, type Transition, type TransitionDir } from "./transition-library";

type C = CanvasRenderingContext2D;
type Img = CanvasImageSource;
interface Env { ctx: C; prev: Img; next: Img; p: number; q: number; k: number; dir: TransitionDir | null; v: { x: number; y: number }; W: number; H: number; t: number }

const rnd = (i: number) => {
  const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
  return v - Math.floor(v);
};
const full = (e: Env, img: Img, alpha = 1, dx = 0, dy = 0) => {
  if (alpha <= 0) return;
  e.ctx.globalAlpha = Math.min(1, alpha);
  e.ctx.drawImage(img, dx, dy, e.W, e.H);
  e.ctx.globalAlpha = 1;
};
const black = (e: Env, alpha = 1, color = "0,0,0") => {
  if (alpha <= 0) return;
  e.ctx.fillStyle = `rgba(${color},${Math.min(1, alpha)})`;
  e.ctx.fillRect(0, 0, e.W, e.H);
};
/** Image agrandie ou tournée autour d'un point (fractions du cadre). */
const placed = (e: Env, img: Img, scale: number, alpha: number, rot = 0, cx = 0.5, cy = 0.5) => {
  if (alpha <= 0) return;
  const { ctx, W, H } = e;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(cx * W, cy * H);
  if (rot) ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -cx * W, -cy * H, W, H);
  ctx.restore();
};
const clipped = (e: Env, path: (c: C) => void, draw: () => void) => {
  e.ctx.save();
  e.ctx.beginPath();
  path(e.ctx);
  e.ctx.clip();
  draw();
  e.ctx.restore();
};
const STRIPS = 36;
/** Face en perspective : la bande source [s0, s1] est dessinée entre d0 et d1, sa hauteur (ou largeur si `vertical`) passant de h0 à h1. */
function face(e: Env, img: Img, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, shade: number, vertical: boolean) {
  const { ctx, W, H } = e;
  if (Math.abs(d1 - d0) < 0.002) return;
  const L = vertical ? H : W, T = vertical ? W : H;
  for (let i = 0; i < STRIPS; i++) {
    const u0 = i / STRIPS, u1 = (i + 1) / STRIPS;
    const sa = (s0 + (s1 - s0) * u0) * L, sw = ((s1 - s0) / STRIPS) * L;
    const da = (d0 + (d1 - d0) * u0) * L, dw = ((d1 - d0) / STRIPS) * L + 1;
    const h = (h0 + (h1 - h0) * ((u0 + u1) / 2)) * T, o = (T - h) / 2;
    if (vertical) ctx.drawImage(img, 0, sa, W, sw, o, da, h, dw);
    else ctx.drawImage(img, sa, 0, sw, H, da, o, dw, h);
  }
  if (shade > 0) {
    const a = Math.min(d0, d1) * L, b = Math.abs(d1 - d0) * L, m = Math.max(h0, h1) * T, o = (T - m) / 2;
    ctx.fillStyle = `rgba(0,0,0,${Math.min(0.85, shade)})`;
    if (vertical) ctx.fillRect(o, a, m, b);
    else ctx.fillRect(a, o, b, m);
  }
}
let small: HTMLCanvasElement | null = null;
/** Copie très réduite : agrandie, elle donne un halo sans `ctx.filter`. */
function halo(e: Env, img: Img): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (!small) small = document.createElement("canvas");
  const w = Math.max(2, Math.round(e.W / 18)), h = Math.max(2, Math.round(e.H / 18));
  if (small.width !== w || small.height !== h) { small.width = w; small.height = h; }
  small.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return small;
}
const bump = (p: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, p)));

const RENDER: Record<string, (e: Env) => void> = {
  dissolution: (e) => {
    full(e, e.prev);
    // Intensité = grosseur du grain : de fines poussières (faible) à de larges éclats (forte).
    const cols = Math.round(40 - 24 * e.k), rows = Math.max(2, Math.round((cols * e.H) / e.W));
    const cw = e.W / cols, ch = e.H / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const a = dissolveAlpha(rnd(y * cols + x), e.p);
        if (a <= 0) continue;
        e.ctx.globalAlpha = a;
        e.ctx.drawImage(e.next, x * cw, y * ch, cw, ch, x * cw, y * ch, cw + 0.5, ch + 0.5);
      }
    }
    e.ctx.globalAlpha = 1;
  },
  "fondu-noir": (e) => { if (e.p < 0.5) { full(e, e.prev); black(e, e.p * 2); } else { full(e, e.next); black(e, (1 - e.p) * 2); } },
  "fondu-blanc": (e) => { if (e.p < 0.5) { full(e, e.prev); black(e, e.p * 2, "255,255,255"); } else { full(e, e.next); black(e, (1 - e.p) * 2, "255,255,255"); } },
  pousse: (e) => {
    black(e);
    full(e, e.prev, 1, e.v.x * e.q * e.W, e.v.y * e.q * e.H);
    full(e, e.next, 1, e.v.x * (e.q - 1) * e.W, e.v.y * (e.q - 1) * e.H);
  },
  elastique: (e) => {
    const q = e.q + (easeValue("elastique", e.p) - e.q) * e.k;
    black(e);
    full(e, e.prev, 1, e.v.x * q * e.W, e.v.y * q * e.H);
    full(e, e.next, 1, e.v.x * (q - 1) * e.W, e.v.y * (q - 1) * e.H);
  },
  "zoom-avant": (e) => { full(e, e.next); placed(e, e.prev, 1 + 1.6 * e.k * e.q, 1 - e.q); },
  "zoom-arriere": (e) => { full(e, e.prev); placed(e, e.next, 1 + 1.2 * e.k * (1 - e.q), e.q); },
  "zoom-flou": (e) => {
    const img = e.p < 0.5 ? e.prev : e.next;
    const s = 1 + 0.7 * e.k * (e.p < 0.5 ? smooth(e.p * 2) : 1 - smooth(e.p * 2 - 1));
    black(e);
    for (let i = 0; i < 6; i++) placed(e, img, s * (1 + 0.045 * i * e.k * bump(e.p)), 1 / (i + 1));
    black(e, 0.35 * e.k * bump(e.p) ** 4, "255,255,255");
  },
  tourbillon: (e) => {
    const sign = e.dir === "droite" ? 1 : -1;
    black(e);
    placed(e, e.next, 0.4 + 0.6 * e.q, e.q, -sign * (1 - e.q) * 1.6 * e.k);
    placed(e, e.prev, 1 - 0.6 * e.q, 1 - e.q, sign * e.q * 1.6 * e.k);
  },
  pivot: (e) => {
    const right = e.dir === "droite";
    full(e, e.next);
    black(e, 0.55 * e.k * (1 - e.q));
    placed(e, e.prev, 1, 1, (right ? 1 : -1) * e.q * 1.75, right ? 1 : 0, 1);
  },
  volet: (e) => {
    const n = Math.round(4 + 8 * e.k), vertical = e.dir === "haut" || e.dir === "bas", back = e.dir === "gauche" || e.dir === "haut";
    full(e, e.prev);
    clipped(e, (c) => {
      for (let i = 0; i < n; i++) {
        const size = (vertical ? e.H : e.W) / n, a = i * size + (back ? size * (1 - e.q) : 0), b = size * e.q;
        if (vertical) c.rect(0, a, e.W, b + 0.5); else c.rect(a, 0, b + 0.5, e.H);
      }
    }, () => full(e, e.next));
  },
  horloge: (e) => {
    const sign = e.dir === "gauche" ? -1 : 1, a0 = -Math.PI / 2;
    full(e, e.prev);
    clipped(e, (c) => { c.moveTo(e.W / 2, e.H / 2); c.arc(e.W / 2, e.H / 2, Math.hypot(e.W, e.H), a0, a0 + sign * e.q * Math.PI * 2, sign < 0); c.closePath(); }, () => full(e, e.next));
  },
  diagonale: (e) => {
    const s = 2 * e.q, left = e.dir === "gauche", x = (v: number) => (left ? e.W - v : v);
    full(e, e.prev);
    clipped(e, (c) => { c.moveTo(x(0), 0); c.lineTo(x(s * e.W), 0); c.lineTo(x(0), s * e.H); c.closePath(); }, () => full(e, e.next));
    const a = 0.75 * e.k * bump(e.p);
    if (a > 0.01) {
      e.ctx.save();
      e.ctx.strokeStyle = `rgba(255,255,255,${a})`;
      e.ctx.lineWidth = Math.max(2, 0.012 * e.W * e.k);
      e.ctx.beginPath(); e.ctx.moveTo(x(s * e.W), 0); e.ctx.lineTo(x(0), s * e.H); e.ctx.stroke();
      e.ctx.restore();
    }
  },
  iris: (e) => {
    const R = Math.hypot(e.W, e.H) / 2, closing = e.p < 0.5;
    black(e);
    clipped(e, (c) => c.arc(e.W / 2, e.H / 2, Math.max(0.01, R * (closing ? 1 - smooth(e.p * 2) : smooth(e.p * 2 - 1))), 0, Math.PI * 2), () => full(e, closing ? e.prev : e.next));
  },
  rideau: (e) => {
    const vertical = e.dir === "haut";
    full(e, e.next);
    const o = e.q * 0.5;
    if (vertical) {
      e.ctx.drawImage(e.prev, 0, 0, e.W, e.H / 2, 0, -o * e.H, e.W, e.H / 2);
      e.ctx.drawImage(e.prev, 0, e.H / 2, e.W, e.H / 2, 0, e.H / 2 + o * e.H, e.W, e.H / 2);
    } else {
      e.ctx.drawImage(e.prev, 0, 0, e.W / 2, e.H, -o * e.W, 0, e.W / 2, e.H);
      e.ctx.drawImage(e.prev, e.W / 2, 0, e.W / 2, e.H, e.W / 2 + o * e.W, 0, e.W / 2, e.H);
    }
  },
  "fuite-lumiere": (e) => {
    full(e, e.prev);
    full(e, e.next, e.q);
    const along = e.v.x !== 0 ? e.W : e.H, sign = e.v.x + e.v.y, c0 = (sign > 0 ? -0.4 + 1.8 * e.p : 1.4 - 1.8 * e.p) * along, half = 0.55 * along;
    const g = e.v.x !== 0 ? e.ctx.createLinearGradient(c0 - half, 0, c0 + half, 0) : e.ctx.createLinearGradient(0, c0 - half, 0, c0 + half);
    const a = e.k * bump(e.p);
    g.addColorStop(0, "rgba(255,90,20,0)"); g.addColorStop(0.35, `rgba(255,110,30,${0.75 * a})`); g.addColorStop(0.5, `rgba(255,225,150,${a})`);
    g.addColorStop(0.65, `rgba(255,70,90,${0.7 * a})`); g.addColorStop(1, "rgba(255,60,120,0)");
    e.ctx.save();
    e.ctx.globalCompositeOperation = "lighter";
    e.ctx.fillStyle = g;
    e.ctx.fillRect(0, 0, e.W, e.H);
    e.ctx.restore();
  },
  eclat: (e) => {
    full(e, e.prev);
    full(e, e.next, e.q);
    const a = bump(e.p), glow = halo(e, e.p < 0.5 ? e.prev : e.next);
    e.ctx.save();
    e.ctx.globalCompositeOperation = "lighter";
    if (glow) { e.ctx.globalAlpha = Math.min(1, a * e.k); e.ctx.drawImage(glow, 0, 0, e.W, e.H); e.ctx.globalAlpha = 1; }
    black(e, 0.85 * e.k * a ** 3, "255,255,255");
    e.ctx.restore();
  },
  rayon: (e) => {
    const bw = 0.06 + 0.12 * e.k, vertical = e.v.y !== 0, back = e.v.x + e.v.y < 0, L = vertical ? e.H : e.W;
    const edge = e.q * (1 + bw), pos = (back ? 1 - edge : edge) * L;
    full(e, e.prev);
    clipped(e, (c) => {
      const a = back ? pos : 0, b = back ? L - pos : pos;
      if (vertical) c.rect(0, a, e.W, Math.max(0, b)); else c.rect(a, 0, Math.max(0, b), e.H);
    }, () => full(e, e.next));
    const c0 = pos + (back ? 1 : -1) * (bw * L) / 2, half = bw * L;
    const g = vertical ? e.ctx.createLinearGradient(0, c0 - half, 0, c0 + half) : e.ctx.createLinearGradient(c0 - half, 0, c0 + half, 0);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, `rgba(255,250,225,${Math.min(1, 0.5 + 0.5 * e.k)})`); g.addColorStop(1, "rgba(255,255,255,0)");
    e.ctx.save();
    e.ctx.globalCompositeOperation = "lighter";
    e.ctx.fillStyle = g;
    e.ctx.fillRect(0, 0, e.W, e.H);
    e.ctx.restore();
  },
  cube: (e) => {
    const f = cubeFaces(e.p, e.k), vertical = e.v.y !== 0, back = e.v.x + e.v.y > 0;
    black(e);
    if (back) {
      face(e, e.next, 0, 1, 0, 1 - f.joint, f.nextFar, f.near, f.nextShade, vertical);
      face(e, e.prev, 0, 1, 1 - f.joint, 1, f.near, f.prevFar, f.prevShade, vertical);
    } else {
      face(e, e.prev, 0, 1, 0, f.joint, f.prevFar, f.near, f.prevShade, vertical);
      face(e, e.next, 0, 1, f.joint, 1, f.near, f.nextFar, f.nextShade, vertical);
    }
  },
  retournement: (e) => {
    const f = flipFace(e.p, e.k), vertical = e.v.y !== 0, sign = (e.v.x + e.v.y > 0 ? 1 : -1) * (f.front ? 1 : -1);
    black(e);
    face(e, f.front ? e.prev : e.next, 0, 1, 0.5 - f.half, 0.5 + f.half, 1 - f.skew * sign, 1 + f.skew * sign, 0.5 * bump(e.p), vertical);
  },
  porte: (e) => {
    black(e);
    placed(e, e.next, 0.82 + 0.18 * e.q, 1);
    black(e, 0.6 * (1 - e.q));
    const w = 0.5 * (1 - e.q), far = 1 - (0.15 + 0.3 * e.k) * e.q;
    face(e, e.prev, 0, 0.5, 0, w, 1, far, 0.45 * e.q, false);
    face(e, e.prev, 0.5, 1, 1 - w, 1, far, 1, 0.45 * e.q, false);
  },
  fouet: (e) => {
    const q = smooth(smooth(e.p)), blur = e.k * bump(e.p);
    black(e);
    for (const [img, o] of [[e.prev, q], [e.next, q - 1]] as const) {
      for (let i = 0; i < 6; i++) {
        const s = o + i * 0.035 * blur;
        full(e, img, 1 / (i + 1), e.v.x * s * e.W, e.v.y * s * e.H);
      }
    }
  },
  secousse: (e) => {
    const amp = 0.05 * e.k * bump(e.p), dx = Math.sin(e.t * 95) * amp * e.W, dy = Math.cos(e.t * 81) * amp * e.H;
    black(e);
    e.ctx.save();
    e.ctx.translate(dx, dy);
    placed(e, e.prev, 1 + amp * 3, 1);
    e.ctx.restore();
    e.ctx.save();
    e.ctx.translate(-dx, -dy);
    placed(e, e.next, 1 + amp * 3, e.q);
    e.ctx.restore();
  },
  bandes: (e) => {
    const closing = e.p < 0.5, h = (e.H / 2) * (closing ? smooth(e.p * 2) : 1 - smooth(e.p * 2 - 1));
    full(e, closing ? e.prev : e.next);
    e.ctx.fillStyle = "#000";
    e.ctx.fillRect(0, 0, e.W, h);
    e.ctx.fillRect(0, e.H - h, e.W, h + 1);
  },
  "film-brule": (e) => {
    full(e, e.prev);
    full(e, e.next, e.q);
    const a = e.k * bump(e.p), R = Math.max(e.W, e.H);
    e.ctx.save();
    e.ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i++) {
      const x = rnd(i * 3 + 1) * e.W, y = rnd(i * 3 + 2) * e.H, r = R * (0.12 + bump(e.p) * (0.25 + 0.4 * rnd(i * 3 + 3))) * (0.9 + 0.1 * Math.sin(e.t * 40 + i));
      const g = e.ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,250,220,${a})`); g.addColorStop(0.35, `rgba(255,150,40,${0.8 * a})`); g.addColorStop(0.7, `rgba(190,40,10,${0.45 * a})`); g.addColorStop(1, "rgba(120,10,0,0)");
      e.ctx.fillStyle = g;
      e.ctx.fillRect(0, 0, e.W, e.H);
    }
    e.ctx.restore();
  },
};
export const TRANSITION_RENDER_IDS: readonly string[] = Object.keys(RENDER);

/** Compose la transition `id` à l'avancement p (0…1) sur tout le canvas (W × H pixels). Renvoie false si elle n'a pas de rendu composé. */
export function drawTransition(
  ctx: C, id: string, prev: Img, next: Img, p: number, W: number, H: number, opts: { amount?: number; dir?: TransitionDir | null; t?: number } = {},
): boolean {
  const fn = RENDER[id];
  if (!fn) return false;
  const dir = opts.dir ?? transitionDir(id as Transition);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  try {
    // Images exactes aux deux extrémités : ni couture ni reste de flou/lumière au raccord.
    if (p <= 0 || p >= 1) { ctx.drawImage(p <= 0 ? prev : next, 0, 0, W, H); return true; }
    fn({ ctx, prev, next, p: Math.min(1, Math.max(0, p)), q: smooth(p), k: transitionAmount(opts.amount), dir, v: dirVector(dir), W, H, t: opts.t ?? 0 });
  } finally {
    ctx.restore();
  }
  return true;
}
