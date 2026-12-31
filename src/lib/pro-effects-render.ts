/** Rendus supplémentaires de la bibliothèque professionnelle — Canvas 2D, copies réutilisées, aucune ressource externe. */
type C = CanvasRenderingContext2D;
const pads = new Map<string, HTMLCanvasElement>();
function scratch(key: string, w: number, h: number): C {
  let c = pads.get(key);
  if (!c) { c = document.createElement("canvas"); pads.set(key, c); }
  w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const cx = c.getContext("2d")!;
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = "source-over"; cx.filter = "none";
  cx.clearRect(0, 0, w, h);
  return cx;
}
interface Env { ctx: C; W: number; H: number; k: number; t: number; source: HTMLCanvasElement }
const soft = (e: Env, div: number) => {
  const cx = scratch("soft", e.W / div, e.H / div);
  cx.drawImage(e.source, 0, 0, cx.canvas.width, cx.canvas.height);
  return cx.canvas;
};
const zoomed = (e: Env, scale: number, dx = 0, dy = 0) => e.ctx.drawImage(e.source, (e.W * (1 - scale)) / 2 + dx, (e.H * (1 - scale)) / 2 + dy, e.W * scale, e.H * scale);
const RENDER: Record<string, (e: Env) => void> = {
  "pro-glow": (e) => {
    e.ctx.globalCompositeOperation = "screen";
    e.ctx.globalAlpha = 0.6 * e.k;
    e.ctx.drawImage(soft(e, 12 + 18 * e.k), 0, 0, e.W, e.H);
  },
  "pro-neon": (e) => {
    const cx = scratch("neon", e.W / 12, e.H / 12);
    cx.drawImage(e.source, 0, 0, cx.canvas.width, cx.canvas.height);
    cx.globalCompositeOperation = "source-atop";
    cx.fillStyle = `hsl(${240 + 40 * Math.sin(e.t * 1.7)} 100% 62%)`;
    cx.globalAlpha = 0.75;
    cx.fillRect(0, 0, cx.canvas.width, cx.canvas.height);
    e.ctx.globalCompositeOperation = "screen";
    e.ctx.globalAlpha = 0.75 * e.k;
    e.ctx.drawImage(cx.canvas, 0, 0, e.W, e.H);
    e.ctx.globalAlpha = 0.6 * e.k;
    e.ctx.strokeStyle = "#ac8cff"; e.ctx.lineWidth = Math.max(2, e.W * 0.008 * e.k);
    e.ctx.strokeRect(e.W * 0.025, e.H * 0.025, e.W * 0.95, e.H * 0.95);
  },
  "pro-soft": (e) => { e.ctx.globalAlpha = e.k; e.ctx.drawImage(soft(e, 8 + 30 * e.k), 0, 0, e.W, e.H); },
  "pro-file-horizontal": (e) => file(e, false),
  "pro-file-vertical": (e) => file(e, true),
  "pro-tremblement": (e) => {
    e.ctx.clearRect(0, 0, e.W, e.H);
    zoomed(e, 1 + 0.06 * e.k, Math.sin(e.t * 43) * e.W * 0.018 * e.k, Math.cos(e.t * 37) * e.H * 0.012 * e.k);
  },
  "pro-zoom-pulse": (e) => {
    e.ctx.clearRect(0, 0, e.W, e.H);
    zoomed(e, 1 + 0.22 * e.k * (0.5 + 0.5 * Math.sin(e.t * Math.PI * 1.8)));
  },
};
function file(e: Env, vertical: boolean) {
  e.ctx.clearRect(0, 0, e.W, e.H);
  // Copies moyennées par addition : un vrai filé le long d'un axe, pas un flou uniforme.
  e.ctx.globalCompositeOperation = "lighter";
  const taps = 9;
  e.ctx.globalAlpha = 1 / taps;
  for (let i = 0; i < taps; i++) {
    const d = (i / (taps - 1) - 0.5) * 0.085 * e.k;
    zoomed(e, 1 + 0.1 * e.k, vertical ? 0 : d * e.W, vertical ? d * e.H : 0);
  }
}
export const PRO_FX_RENDER_IDS = Object.keys(RENDER);
export function drawProFx(ctx: C, id: string, t: number, W: number, H: number, amount: number): boolean {
  const fn = RENDER[id];
  if (!fn) return false;
  if (amount <= 0) return true;
  const source = scratch("source", W, H);
  source.drawImage(ctx.canvas, 0, 0, W, H);
  ctx.save();
  try { fn({ ctx, W, H, t, k: Math.min(1, Math.max(0.2, amount)), source: source.canvas }); } finally { ctx.restore(); }
  return true;
}
