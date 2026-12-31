/** Rendu des effets de la bibliothèque PANU (navigateur) : tout est dessiné sur le canvas du moteur, à l'aperçu comme à l'export.
 * Les effets « corps » et « visage » reçoivent le suivi calculé sur l'appareil (`fx-tracker.ts`). */
import { drawProFx } from "./pro-effects-render";
export interface Pt { x: number; y: number }
/** Points du visage, en pixels du cadre. `eyeL` est l'œil situé à gauche de l'image. */
export interface FxFace {
  eyeL: Pt; eyeR: Pt; cx: number; cy: number; span: number; angle: number;
  lips: Pt[]; oval: Pt[]; mouth: Pt; mouthOpen: number; nose: Pt; cheekL: Pt; cheekR: Pt; top: Pt; chin: Pt;
}
/** Silhouette de la personne : découpe à la taille du cadre, masque (alpha) et repères en pixels. */
export interface FxBody {
  person: CanvasImageSource; mask: CanvasImageSource;
  box: { x: number; y: number; w: number; h: number };
  head: { x: number; y: number; w: number };
  shoulder: { x: number; y: number; w: number };
}
export interface FxTrack { body?: FxBody; face?: FxFace }

type C = CanvasRenderingContext2D;
interface Env { ctx: C; t: number; W: number; H: number; k: number; u: number; body?: FxBody; face?: FxFace }

const TAU = Math.PI * 2;
const rnd = (i: number) => {
  const v = Math.sin(i * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

const pads = new Map<number, HTMLCanvasElement>();
/** Canvas de travail réutilisé (n° `n`), vidé et remis à zéro. */
function scratch(n: number, w: number, h: number): C {
  let c = pads.get(n);
  if (!c) { c = document.createElement("canvas"); pads.set(n, c); }
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, w, h);
  return g;
}
const snap = (e: Env, n = 0) => { const s = scratch(n, e.W, e.H); s.drawImage(e.ctx.canvas, 0, 0); return s.canvas; };
/** Copie réduite du cadre : agrandie, elle donne un flou sans `ctx.filter` (absent de certains navigateurs). */
const blurred = (e: Env, div = 14, n = 3) => {
  const s = scratch(n, e.W / div, e.H / div);
  s.drawImage(e.ctx.canvas, 0, 0, s.canvas.width, s.canvas.height);
  return s.canvas;
};

function dot(c: C, x: number, y: number, r: number, rgb: string, a: number) {
  if (r <= 0 || a <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function heart(c: C, x: number, y: number, s: number) {
  c.beginPath();
  c.moveTo(x, y + s * 0.4);
  c.bezierCurveTo(x - s, y - s * 0.25, x - s * 0.5, y - s * 0.95, x, y - s * 0.35);
  c.bezierCurveTo(x + s * 0.5, y - s * 0.95, x + s, y - s * 0.25, x, y + s * 0.4);
  c.fill();
}
function star(c: C, x: number, y: number, r: number, points = 4, inner = 0.3, rot = 0) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points - Math.PI / 2;
    const q = i % 2 ? r * inner : r;
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.fill();
}
function poly(c: C, pts: readonly Pt[]) {
  pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  c.closePath();
}
/** Particules qui tombent (dir 1) ou montent (dir -1) en boucle, trajectoires stables. */
function drift(
  e: Env, n: number, seed: number, o: { speed: [number, number]; dir: 1 | -1; sway: number; size: [number, number] },
  draw: (x: number, y: number, s: number, i: number, p: number) => void,
) {
  for (let i = 0; i < n; i++) {
    const p = (rnd(i + seed * 3) + e.t * lerp(o.speed[0], o.speed[1], rnd(i + seed))) % 1;
    const y = o.dir > 0 ? p * 1.14 - 0.07 : 1.07 - p * 1.14;
    const x = rnd(i + seed * 7) + Math.sin(e.t * (0.6 + rnd(i)) + i) * o.sway;
    draw(x * e.W, y * e.H, lerp(o.size[0], o.size[1], rnd(i + seed * 11)) * e.u, i, p);
  }
}
function flames(e: Env, x0: number, x1: number, base: number, height: number, n: number, seed: number, blue = false, size = 1) {
  const c = e.ctx;
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const p = (rnd(i + seed + 40) + e.t * (0.5 + rnd(i + seed) * 0.9)) % 1;
    const x = lerp(x0, x1, rnd(i + seed + 80)) + Math.sin(e.t * 3 + i) * 10 * e.u;
    const r = (1 - p) * (26 + rnd(i + seed + 120) * 44) * e.u * size;
    const rgb = blue ? (p < 0.3 ? "200,240,255" : p < 0.6 ? "60,150,255" : "70,40,230") : p < 0.3 ? "255,235,150" : p < 0.6 ? "255,140,30" : "220,40,15";
    dot(c, x, base - p * height, r, rgb, (1 - p) * 0.5 * e.k);
  }
  c.restore();
}
function bolt(c: C, x0: number, y0: number, x1: number, y1: number, seed: number, width: number, rgb: string, a: number) {
  const n = 12;
  const len = Math.hypot(x1 - x0, y1 - y0);
  c.save();
  c.globalCompositeOperation = "lighter";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(x0, y0);
  for (let i = 1; i <= n; i++) {
    const p = i / n;
    const j = i === n ? 0 : (rnd(seed + i) - 0.5) * len * 0.16;
    c.lineTo(lerp(x0, x1, p) + j, lerp(y0, y1, p) + j * 0.4);
  }
  c.strokeStyle = `rgba(${rgb},${a * 0.45})`;
  c.lineWidth = width * 4;
  c.stroke();
  c.strokeStyle = `rgba(255,255,255,${a})`;
  c.lineWidth = width;
  c.stroke();
  c.restore();
}
function wash(e: Env, mode: GlobalCompositeOperation, fill: string | CanvasGradient, alpha = 1) {
  const c = e.ctx;
  c.save();
  c.globalCompositeOperation = mode;
  c.globalAlpha = alpha;
  c.fillStyle = fill;
  c.fillRect(0, 0, e.W, e.H);
  c.restore();
}
function vignette(e: Env, a: number, inner = 0.3) {
  const far = Math.max(e.W, e.H);
  const g = e.ctx.createRadialGradient(e.W / 2, e.H / 2, far * inner, e.W / 2, e.H / 2, far * 0.72);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${a})`);
  wash(e, "source-over", g);
}
function grain(e: Env, a: number) {
  const s = Math.max(2, Math.round(e.W / 360));
  const f = Math.floor(e.t * 24);
  for (let i = 0; i < 500; i++) {
    e.ctx.fillStyle = i % 2 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.3})`;
    e.ctx.fillRect(rnd(f * 3 + i) * e.W, rnd(f * 5 + i * 1.7) * e.H, s, s);
  }
}
function butterfly(c: C, x: number, y: number, s: number, flap: number, hue: number, rot: number) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side * flap, 1);
    c.fillStyle = `hsl(${hue},90%,62%)`;
    c.beginPath(); c.ellipse(s * 0.55, -s * 0.3, s * 0.6, s * 0.42, -0.5, 0, TAU); c.fill();
    c.fillStyle = `hsl(${hue + 40},90%,70%)`;
    c.beginPath(); c.ellipse(s * 0.4, s * 0.3, s * 0.4, s * 0.3, 0.6, 0, TAU); c.fill();
    c.restore();
  }
  c.fillStyle = "#1a1030";
  c.beginPath(); c.ellipse(0, 0, s * 0.08, s * 0.5, 0, 0, TAU); c.fill();
  c.restore();
}

/* ---------- Silhouette ---------- */
const person = (e: Env) => { if (e.body) e.ctx.drawImage(e.body.person, 0, 0, e.W, e.H); };
/** Silhouette teintée et adoucie (petit canvas agrandi au dessin). */
function sil(e: Env, rgb: string, n = 4) {
  const s = scratch(n, 72, (72 * e.H) / e.W);
  s.drawImage(e.body!.mask, 0, 0, s.canvas.width, s.canvas.height);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = `rgb(${rgb})`;
  s.fillRect(0, 0, s.canvas.width, s.canvas.height);
  return s.canvas;
}
function glow(e: Env, rgb: string, spreads: number[], alpha: number, mode: GlobalCompositeOperation = "screen") {
  const b = e.body!.box;
  const s = sil(e, rgb);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const c = e.ctx;
  c.save();
  c.globalCompositeOperation = mode;
  c.globalAlpha = alpha;
  for (const sp of spreads) {
    c.setTransform(sp, 0, 0, sp, cx - cx * sp, cy - cy * sp);
    c.drawImage(s, 0, 0, e.W, e.H);
  }
  c.restore();
}
/** Découpe de la personne retravaillée par `fn` (teinte, lignes…), toujours limitée à sa silhouette. */
function graded(e: Env, fn: (g: C) => void) {
  const g = scratch(1, e.W, e.H);
  g.drawImage(e.body!.person, 0, 0, e.W, e.H);
  fn(g);
  g.globalCompositeOperation = "destination-in";
  g.globalAlpha = 1;
  g.drawImage(e.body!.person, 0, 0, e.W, e.H);
  return g.canvas;
}
function wing(c: C, S: number, colors: [string, string, string]) {
  const g = c.createLinearGradient(0, -S, S * 1.5, S * 0.6);
  g.addColorStop(0, colors[0]); g.addColorStop(0.55, colors[1]); g.addColorStop(1, colors[2]);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(S * 0.35, -S * 1.25, S * 1.55, -S * 1.2, S * 1.45, -S * 0.25);
  c.bezierCurveTo(S * 1.4, S * 0.1, S * 0.6, S * 0.15, 0, 0);
  c.fill();
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(S * 0.7, S * 0.1, S * 1.2, S * 0.5, S * 0.95, S * 0.95);
  c.bezierCurveTo(S * 0.6, S * 1.15, S * 0.15, S * 0.6, 0, 0);
  c.fill();
  c.strokeStyle = "rgba(255,255,255,0.5)";
  c.lineWidth = Math.max(1, S * 0.012);
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(S * 0.6, -S * (0.9 - i * 0.3), S * (1.3 - i * 0.08), -S * (0.7 - i * 0.33));
    c.stroke();
  }
  c.fillStyle = "rgba(255,255,255,0.75)";
  for (const [x, y, r] of [[1.2, -0.55, 0.07], [0.95, -0.85, 0.05], [0.8, 0.7, 0.06], [1.3, -0.2, 0.04]] as const) {
    c.beginPath(); c.arc(S * x, S * y, S * r, 0, TAU); c.fill();
  }
}
function feather(c: C, S: number) {
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 7; i++) {
      const a = -1.15 + i * 0.3 + row * 0.08;
      const len = S * (1.5 - row * 0.32) * (1 - Math.abs(i - 2.5) * 0.07);
      c.save();
      c.rotate(a);
      const g = c.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(1, row ? "rgba(225,235,255,0.9)" : "rgba(200,215,250,0.85)");
      c.fillStyle = g;
      c.beginPath(); c.ellipse(len * 0.52, 0, len * 0.5, S * 0.12, 0, 0, TAU); c.fill();
      c.restore();
    }
  }
}
function wings(e: Env, kind: "papillon" | "ange") {
  const b = e.body!;
  const c = e.ctx;
  const S = Math.min(e.W * 0.4, Math.max(b.shoulder.w * 0.7, e.W * 0.18));
  const flap = kind === "papillon" ? 0.78 + 0.22 * Math.sin(e.t * 5) : 0.9 + 0.1 * Math.sin(e.t * 2.4);
  c.save();
  c.globalAlpha = 0.35 + 0.65 * e.k;
  for (const side of [-1, 1]) {
    c.save();
    c.translate(b.shoulder.x + side * b.shoulder.w * 0.12, b.shoulder.y + b.shoulder.w * 0.12);
    c.scale(side * flap, 1);
    c.shadowColor = kind === "papillon" ? "rgba(190,120,255,0.9)" : "rgba(255,255,255,0.9)";
    c.shadowBlur = 24 * e.u;
    if (kind === "papillon") wing(c, S, ["#ff5fd2", "#8b5cf6", "#22d3ee"]);
    else feather(c, S);
    c.restore();
  }
  c.restore();
  person(e);
}
function bodyFire(e: Env, blue: boolean) {
  const b = e.body!.box;
  glow(e, blue ? "40,120,255" : "255,70,10", [1.05, 1.12], 0.75 * e.k);
  flames(e, b.x - b.w * 0.05, b.x + b.w * 1.05, b.y + b.h, b.h * 1.05, 70, blue ? 900 : 300, blue, 1.5);
  person(e);
  e.ctx.drawImage(graded(e, (g) => {
    g.globalCompositeOperation = "soft-light";
    g.fillStyle = blue ? "rgba(60,140,255,0.8)" : "rgba(255,90,0,0.8)";
    g.fillRect(0, 0, e.W, e.H);
  }), 0, 0);
  flames(e, b.x, b.x + b.w, b.y + b.h, b.h * 0.4, 14, blue ? 950 : 350, blue, 0.8);
}
function aura(e: Env, rgb: string, rgb2: string) {
  const pulse = 1 + 0.03 * Math.sin(e.t * 4);
  glow(e, rgb2, [1.22 * pulse, 1.14 * pulse], 0.55 * e.k);
  glow(e, rgb, [1.08 * pulse, 1.04], 0.9 * e.k);
  const b = e.body!.box;
  e.ctx.save();
  e.ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 26; i++) {
    const p = (rnd(i + 5) + e.t * (0.15 + rnd(i) * 0.25)) % 1;
    const side = i % 2 ? 1 : -1;
    dot(e.ctx, b.x + b.w / 2 + side * b.w * (0.45 + rnd(i + 9) * 0.25), b.y + b.h * (1 - p), (5 + rnd(i + 20) * 9) * e.u, rgb, (1 - p) * e.k);
  }
  e.ctx.restore();
  person(e);
}
function ribbons(e: Env, front: boolean) {
  const b = e.body!.box;
  const c = e.ctx;
  c.save();
  c.globalCompositeOperation = "lighter";
  c.lineCap = "round";
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 90; i++) {
      const p = i / 90;
      const a = p * TAU * 2.5 + e.t * 2.2 + r * 2.1;
      const depth = Math.sin(a);
      if ((depth > 0) !== front) continue;
      const x = b.x + b.w / 2 + Math.cos(a) * b.w * 0.62;
      const y = b.y + b.h * (1 - ((p + e.t * 0.07 + r * 0.33) % 1));
      dot(c, x, y, (9 + 5 * depth) * e.u, r === 0 ? "140,200,255" : r === 1 ? "200,150,255" : "255,220,160", 0.55 * e.k);
    }
  }
  c.restore();
}
function backdrop(e: Env, kind: string) {
  const { ctx: c, W, H, t } = e;
  const sky = (stops: [number, string][]) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    stops.forEach(([p, col]) => g.addColorStop(p, col));
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  };
  if (kind === "sunset") {
    sky([[0, "#2b1055"], [0.45, "#d94f70"], [0.7, "#ffb347"], [1, "#3a1c40"]]);
    dot(c, W / 2, H * 0.62, W * 0.55, "255,220,140", 0.9);
    c.fillStyle = "#fff3c4";
    c.beginPath(); c.arc(W / 2, H * 0.62, W * 0.11, 0, TAU); c.fill();
    c.fillStyle = "rgba(40,16,50,0.92)";
    c.beginPath(); c.moveTo(0, H);
    for (let x = 0; x <= 10; x++) c.lineTo((x / 10) * W, H * (0.74 + 0.05 * Math.sin(x * 1.7) + 0.02 * Math.sin(x * 5.1)));
    c.lineTo(W, H); c.fill();
  } else if (kind === "espace") {
    sky([[0, "#05020f"], [0.5, "#1a0b3d"], [1, "#03010a"]]);
    dot(c, W * 0.25, H * 0.3, W * 0.6, "150,70,255", 0.45);
    dot(c, W * 0.8, H * 0.65, W * 0.55, "40,140,255", 0.4);
    c.fillStyle = "#fff";
    for (let i = 0; i < 140; i++) {
      c.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.5 + rnd(i)) + i));
      const s = (0.8 + rnd(i + 3) * 2.2) * e.u;
      c.fillRect(rnd(i + 11) * W, rnd(i + 29) * H, s, s);
    }
    c.globalAlpha = 1;
  } else if (kind === "neon") {
    sky([[0, "#0a0420"], [1, "#16062e"]]);
    c.save();
    c.globalCompositeOperation = "lighter";
    c.lineWidth = 6 * e.u;
    for (let i = 0; i < 5; i++) {
      const y = H * (0.12 + i * 0.16) + Math.sin(t + i) * H * 0.01;
      c.strokeStyle = i % 2 ? "rgba(255,60,200,0.9)" : "rgba(60,200,255,0.9)";
      c.shadowColor = c.strokeStyle; c.shadowBlur = 30 * e.u;
      c.beginPath(); c.moveTo(W * 0.08, y); c.lineTo(W * 0.92, y); c.stroke();
    }
    c.restore();
    dot(c, W / 2, H, W * 0.9, "140,60,255", 0.5);
  } else if (kind === "ville") {
    sky([[0, "#070b22"], [0.6, "#1b2350"], [1, "#3b2a5a"]]);
    dot(c, W * 0.78, H * 0.16, W * 0.16, "255,250,220", 0.9);
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < 9; i++) {
        const bw = W / 8, bx = i * bw * 0.95 - layer * bw * 0.4;
        const bh = H * (0.22 + rnd(i + layer * 30) * 0.3) * (layer ? 0.75 : 1);
        c.fillStyle = layer ? "#0a0d22" : "#141a3c";
        c.fillRect(bx, H - bh, bw * 0.85, bh);
        for (let wy = 0; wy < 14; wy++) for (let wx = 0; wx < 4; wx++) {
          if (rnd(i * 97 + wy * 13 + wx + layer * 7 + Math.floor(t * 0.4 + rnd(i + wy)) ) < 0.55) continue;
          c.fillStyle = rnd(i + wy + wx) > 0.5 ? "rgba(255,220,140,0.9)" : "rgba(150,210,255,0.85)";
          c.fillRect(bx + bw * (0.1 + wx * 0.19), H - bh + bh * 0.06 + wy * bh * 0.065, bw * 0.09, bh * 0.03);
        }
      }
    }
  } else if (kind === "aurore") {
    sky([[0, "#020814"], [0.7, "#062a3a"], [1, "#04121c"]]);
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let band = 0; band < 3; band++) {
      for (let x = 0; x < 40; x++) {
        const px = (x / 40) * W;
        const top = H * (0.12 + band * 0.1 + 0.07 * Math.sin(x * 0.35 + t * 0.8 + band * 2));
        const g = c.createLinearGradient(0, top, 0, top + H * 0.42);
        g.addColorStop(0, band === 1 ? "rgba(170,90,255,0.22)" : "rgba(60,255,170,0.26)");
        g.addColorStop(1, "rgba(60,255,170,0)");
        c.fillStyle = g;
        c.fillRect(px, top, W / 40 + 1, H * 0.42);
      }
    }
    c.restore();
  } else {
    sky([[0, "#3fa9f5"], [0.5, "#b8ecff"], [0.52, "#1e9bd7"], [0.72, "#36c5e0"], [0.74, "#f6dfa4"], [1, "#e2bd74"]]);
    dot(c, W * 0.2, H * 0.14, W * 0.3, "255,250,200", 0.95);
    c.strokeStyle = "rgba(255,255,255,0.55)";
    c.lineWidth = 3 * e.u;
    for (let i = 0; i < 4; i++) {
      const y = H * (0.56 + i * 0.045) + Math.sin(t * 1.5 + i) * H * 0.006;
      c.beginPath(); c.moveTo(0, y);
      for (let x = 0; x <= 8; x++) c.quadraticCurveTo(((x + 0.5) / 8) * W, y + (x % 2 ? 8 : -8) * e.u, ((x + 1) / 8) * W, y);
      c.stroke();
    }
    c.save();
    c.translate(W * 0.86, H * 0.74);
    c.strokeStyle = "#5a3b1e"; c.lineWidth = 14 * e.u; c.lineCap = "round";
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-W * 0.04, -H * 0.18, W * 0.01, -H * 0.36); c.stroke();
    c.translate(W * 0.01, -H * 0.36);
    c.fillStyle = "#1f7a3a";
    for (let i = 0; i < 7; i++) {
      c.save(); c.rotate(-2.7 + i * 0.75 + Math.sin(t + i) * 0.04);
      c.beginPath(); c.ellipse(W * 0.11, 0, W * 0.13, W * 0.028, 0, 0, TAU); c.fill(); c.restore();
    }
    c.restore();
  }
}
function decor(e: Env, kind: string) {
  const c = e.ctx;
  c.save();
  c.globalAlpha = 0.4 + 0.6 * e.k;
  backdrop(e, kind);
  c.restore();
  person(e);
}

/* ---------- Visage ---------- */
function onFace(e: Env, fn: (c: C, s: number) => void) {
  const f = e.face!;
  e.ctx.save();
  e.ctx.translate(f.cx, f.cy);
  e.ctx.rotate(f.angle);
  fn(e.ctx, f.span);
  e.ctx.restore();
}
function lipstick(e: Env, rgb: string, a: number) {
  const c = e.ctx;
  c.save();
  c.globalCompositeOperation = "multiply";
  c.fillStyle = `rgba(${rgb},${a})`;
  c.beginPath(); poly(c, e.face!.lips); c.fill();
  c.restore();
}
function blush(e: Env, rgb: string, a: number) {
  const f = e.face!;
  for (const p of [f.cheekL, f.cheekR]) dot(e.ctx, p.x, p.y, f.span * 0.42, rgb, a);
}
/** Lissage : copie floue du cadre limitée au visage, yeux et bouche préservés. */
function smooth(e: Env, a: number) {
  const f = e.face!;
  const soft = blurred(e, 7, 3);
  const g = scratch(1, e.W, e.H);
  g.drawImage(soft, 0, 0, e.W, e.H);
  g.globalCompositeOperation = "destination-in";
  g.beginPath(); poly(g, f.oval); g.fill();
  g.globalCompositeOperation = "destination-out";
  for (const p of [f.eyeL, f.eyeR]) { g.beginPath(); g.ellipse(p.x, p.y, f.span * 0.24, f.span * 0.15, f.angle, 0, TAU); g.fill(); }
  g.beginPath(); poly(g, f.lips); g.fill();
  g.beginPath(); g.ellipse(f.nose.x, f.nose.y + f.span * 0.06, f.span * 0.14, f.span * 0.08, 0, 0, TAU); g.fill();
  e.ctx.save();
  e.ctx.globalAlpha = a;
  e.ctx.drawImage(g.canvas, 0, 0);
  e.ctx.restore();
}
/** Agrandit une zone ronde du visage (bords fondus). */
function magnify(e: Env, p: Pt, r: number, zoom: number) {
  const g = scratch(1, r * 2, r * 2);
  const sw = (r * 2) / zoom;
  g.drawImage(e.ctx.canvas, p.x - sw / 2, p.y - sw / 2, sw, sw, 0, 0, r * 2, r * 2);
  g.globalCompositeOperation = "destination-in";
  const m = g.createRadialGradient(r, r, r * 0.6, r, r, r);
  m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = m;
  g.fillRect(0, 0, r * 2, r * 2);
  e.ctx.drawImage(g.canvas, p.x - r, p.y - r);
}
function glasses(e: Env, hearts: boolean) {
  onFace(e, (c, s) => {
    c.lineWidth = s * 0.05;
    c.strokeStyle = hearts ? "#ff2d78" : "#0b0b12";
    for (const x of [-s / 2, s / 2]) {
      if (hearts) {
        c.fillStyle = "rgba(255,45,120,0.78)";
        heart(c, x, s * 0.02, s * 0.36);
        c.fillStyle = "rgba(255,255,255,0.5)";
        c.beginPath(); c.ellipse(x - s * 0.12, -s * 0.1, s * 0.07, s * 0.03, -0.6, 0, TAU); c.fill();
      } else {
        const g = c.createLinearGradient(0, -s * 0.25, 0, s * 0.25);
        g.addColorStop(0, "rgba(10,10,25,0.95)"); g.addColorStop(1, "rgba(60,40,90,0.75)");
        c.fillStyle = g;
        c.beginPath(); c.ellipse(x, 0, s * 0.34, s * 0.25, 0, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = "rgba(255,255,255,0.35)";
        c.beginPath(); c.ellipse(x - s * 0.12, -s * 0.09, s * 0.1, s * 0.035, -0.5, 0, TAU); c.fill();
      }
    }
    c.beginPath(); c.moveTo(-s * 0.17, -s * 0.03); c.quadraticCurveTo(0, -s * 0.12, s * 0.17, -s * 0.03); c.stroke();
  });
}
function ears(e: Env, kind: "chat" | "lapin") {
  onFace(e, (c, s) => {
    const top = -s * 1.05;
    const wag = Math.sin(e.t * 3) * 0.05;
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * s * 0.5, top);
      c.rotate(side * (kind === "chat" ? 0.25 : 0.12) + wag * side);
      if (kind === "chat") {
        c.fillStyle = "#2b1d18";
        c.beginPath(); c.moveTo(-s * 0.3, s * 0.15); c.lineTo(0, -s * 0.6); c.lineTo(s * 0.3, s * 0.15); c.closePath(); c.fill();
        c.fillStyle = "#ff9db8";
        c.beginPath(); c.moveTo(-s * 0.16, s * 0.1); c.lineTo(0, -s * 0.38); c.lineTo(s * 0.16, s * 0.1); c.closePath(); c.fill();
      } else {
        c.fillStyle = "#f4f1f6";
        c.beginPath(); c.ellipse(0, -s * 0.55, s * 0.17, s * 0.62, 0, 0, TAU); c.fill();
        c.fillStyle = "#ffb3c9";
        c.beginPath(); c.ellipse(0, -s * 0.5, s * 0.08, s * 0.44, 0, 0, TAU); c.fill();
      }
      c.restore();
    }
  });
  const f = e.face!;
  const c = e.ctx;
  c.fillStyle = kind === "chat" ? "#1c1210" : "#ff8fb0";
  c.beginPath(); c.ellipse(f.nose.x, f.nose.y, f.span * 0.1, f.span * 0.07, 0, 0, TAU); c.fill();
  if (kind === "chat") {
    c.strokeStyle = "rgba(255,255,255,0.9)";
    c.lineWidth = Math.max(1.5, f.span * 0.018);
    for (const side of [-1, 1]) for (const dy of [-0.08, 0.02, 0.12]) {
      c.beginPath(); c.moveTo(f.nose.x + side * f.span * 0.2, f.nose.y + f.span * 0.1);
      c.lineTo(f.nose.x + side * f.span * 0.85, f.nose.y + f.span * (0.1 + dy * 2)); c.stroke();
    }
  }
}

/* ---------- Mises en page photo ---------- */
function grid(e: Env, cols: number, rows: number) {
  const s = snap(e);
  const c = e.ctx;
  const gap = 4 * e.u;
  c.fillStyle = "#000";
  c.fillRect(0, 0, e.W, e.H);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    c.drawImage(s, (x * e.W) / cols + gap / 2, (y * e.H) / rows + gap / 2, e.W / cols - gap, e.H / rows - gap);
  }
}
function border(e: Env, inset: number, width: number, style: string | CanvasGradient, blur = 0, glowColor = "") {
  const c = e.ctx;
  c.save();
  c.strokeStyle = style;
  c.lineWidth = width;
  if (blur) { c.shadowBlur = blur; c.shadowColor = glowColor; }
  c.strokeRect(inset, inset, e.W - inset * 2, e.H - inset * 2);
  c.restore();
}

/** Tous les effets de la bibliothèque. La clé est l'identifiant du catalogue (`fx-library.ts`). */
const FX: Record<string, (e: Env) => void> = {
  /* Corps */
  "ailes-papillon": (e) => wings(e, "papillon"),
  "ailes-ange": (e) => wings(e, "ange"),
  fantome: (e) => {
    const g = graded(e, (s) => {
      s.globalCompositeOperation = "saturation"; s.fillStyle = "#000"; s.fillRect(0, 0, e.W, e.H);
      s.globalCompositeOperation = "screen"; s.fillStyle = "rgba(150,200,255,0.55)"; s.fillRect(0, 0, e.W, e.H);
    });
    const c = e.ctx;
    c.save();
    c.globalCompositeOperation = "screen";
    for (let i = 3; i >= 1; i--) {
      c.globalAlpha = (0.42 / i) * e.k + 0.08;
      const dx = Math.sin(e.t * 1.4 + i) * e.W * 0.07 * i;
      c.drawImage(g, dx, -e.H * 0.012 * i + Math.cos(e.t * 1.1 + i) * e.H * 0.01);
    }
    c.restore();
    glow(e, "170,210,255", [1.06], 0.45 * e.k);
    person(e);
  },
  "feu-infernal": (e) => bodyFire(e, false),
  "flammes-bleues": (e) => bodyFire(e, true),
  "aura-energie": (e) => aura(e, "120,190,255", "150,90,255"),
  "aura-doree": (e) => aura(e, "255,215,120", "255,140,40"),
  halo: (e) => {
    const h = e.body!.head;
    const c = e.ctx;
    const y = h.y - h.w * 0.18 + Math.sin(e.t * 2) * h.w * 0.03;
    c.save();
    c.globalCompositeOperation = "lighter";
    dot(c, h.x, y, h.w * 1.1, "255,225,140", 0.45 * e.k);
    c.strokeStyle = `rgba(255,236,170,${0.5 + 0.5 * e.k})`;
    c.shadowColor = "rgba(255,210,90,1)";
    c.shadowBlur = 26 * e.u;
    c.lineWidth = h.w * 0.07;
    c.beginPath(); c.ellipse(h.x, y, h.w * 0.52, h.w * 0.14, 0, 0, TAU); c.stroke();
    c.restore();
  },
  phantom: (e) => {
    const soft = blurred(e, 22, 3);
    const g = scratch(1, e.W, e.H);
    g.drawImage(soft, 0, 0, e.W, e.H);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(sil(e, "0,0,0"), -e.W * 0.02, -e.H * 0.02, e.W * 1.04, e.H * 1.04);
    const c = e.ctx;
    c.save();
    c.globalAlpha = Math.min(0.96, (0.5 + 0.5 * Math.sin(e.t * 1.6)) * (0.45 + 0.55 * e.k));
    c.drawImage(g.canvas, 0, 0);
    c.restore();
    glow(e, "190,220,255", [1.03], 0.25 * e.k);
  },
  mecanique: (e) => {
    const b = e.body!.box;
    e.ctx.drawImage(graded(e, (g) => {
      g.globalCompositeOperation = "saturation"; g.fillStyle = "#000"; g.globalAlpha = 0.85 * e.k; g.fillRect(0, 0, e.W, e.H);
      g.globalAlpha = e.k;
      g.globalCompositeOperation = "overlay"; g.fillStyle = "rgba(120,200,255,0.55)"; g.fillRect(0, 0, e.W, e.H);
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = "rgba(90,230,255,0.55)"; g.lineWidth = 1.5 * e.u;
      const step = 46 * e.u;
      for (let x = b.x; x < b.x + b.w; x += step) { g.beginPath(); g.moveTo(x, b.y); g.lineTo(x, b.y + b.h); g.stroke(); }
      for (let y = b.y; y < b.y + b.h; y += step) { g.beginPath(); g.moveTo(b.x, y); g.lineTo(b.x + b.w, y); g.stroke(); }
      for (let i = 0; i < 16; i++) {
        const x = b.x + rnd(i + 2) * b.w, y = b.y + rnd(i + 40) * b.h;
        g.strokeStyle = "rgba(255,190,90,0.85)";
        g.beginPath(); g.arc(x, y, (8 + rnd(i) * 14) * e.u, e.t * (i % 2 ? 2 : -2), e.t * (i % 2 ? 2 : -2) + 4.2); g.stroke();
      }
      const scan = b.y + ((e.t * 0.45) % 1) * b.h;
      const sg = g.createLinearGradient(0, scan - 40 * e.u, 0, scan + 6 * e.u);
      sg.addColorStop(0, "rgba(90,230,255,0)"); sg.addColorStop(1, "rgba(160,245,255,0.95)");
      g.fillStyle = sg; g.fillRect(b.x, scan - 40 * e.u, b.w, 46 * e.u);
    }), 0, 0);
    glow(e, "80,220,255", [1.03], 0.35 * e.k);
  },
  enveloppement: (e) => { ribbons(e, false); glow(e, "170,190,255", [1.06], 0.4 * e.k); person(e); ribbons(e, true); },
  "particules-corps": (e) => {
    const b = e.body!.box;
    const c = e.ctx;
    glow(e, "255,240,200", [1.05], 0.35 * e.k);
    person(e);
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 70; i++) {
      const a = rnd(i + 1) * TAU + e.t * (0.2 + rnd(i + 3) * 0.5) * (i % 2 ? 1 : -1);
      const rad = 0.52 + 0.25 * rnd(i + 8) + 0.05 * Math.sin(e.t * 2 + i);
      const x = b.x + b.w / 2 + Math.cos(a) * b.w * rad, y = b.y + b.h / 2 + Math.sin(a) * b.h * rad * 0.62;
      const tw = Math.abs(Math.sin(e.t * 3 + i * 1.7));
      c.fillStyle = `rgba(${i % 3 ? "255,240,190" : "190,170,255"},${tw * e.k})`;
      star(c, x, y, (5 + rnd(i + 12) * 10) * e.u * (0.5 + tw), 4, 0.22, e.t + i);
    }
    c.restore();
  },
  "contour-neon": (e) => {
    const hue = (e.t * 60) % 360;
    const rgb = hue < 120 ? "255,40,200" : hue < 240 ? "40,220,255" : "170,90,255";
    glow(e, rgb, [1.1, 1.06], 0.8 * e.k, "lighter");
    glow(e, "255,255,255", [1.035], 0.9 * e.k, "lighter");
    person(e);
  },
  duplication: (e) => {
    const b = e.body!;
    const c = e.ctx;
    const off = b.box.w * (0.55 + 0.1 * Math.sin(e.t * 1.5));
    c.save();
    for (const [dx, a] of [[-off * 1.9, 0.45], [off * 1.9, 0.45], [-off, 0.8], [off, 0.8]] as const) {
      c.globalAlpha = a * (0.4 + 0.6 * e.k);
      c.drawImage(b.person, dx, 0, e.W, e.H);
    }
    c.restore();
    person(e);
  },
  "statue-or": (e) => {
    e.ctx.save();
    e.ctx.globalAlpha = 0.35 + 0.65 * e.k;
    e.ctx.drawImage(graded(e, (g) => {
      g.globalCompositeOperation = "color"; g.fillStyle = "#d9a520"; g.fillRect(0, 0, e.W, e.H);
      g.globalCompositeOperation = "overlay"; g.fillStyle = "rgba(255,215,120,0.6)"; g.fillRect(0, 0, e.W, e.H);
      const x = ((e.t * 0.5) % 1.6 - 0.3) * e.W;
      const sh = g.createLinearGradient(x - e.W * 0.15, 0, x + e.W * 0.15, e.H * 0.2);
      sh.addColorStop(0, "rgba(255,255,255,0)"); sh.addColorStop(0.5, "rgba(255,255,230,0.75)"); sh.addColorStop(1, "rgba(255,255,255,0)");
      g.globalCompositeOperation = "soft-light"; g.fillStyle = sh; g.fillRect(0, 0, e.W, e.H);
    }), 0, 0);
    e.ctx.restore();
  },
  "hologramme-corps": (e) => {
    glow(e, "60,230,255", [1.05], 0.5 * e.k);
    e.ctx.save();
    e.ctx.globalAlpha = (0.82 + 0.18 * Math.sin(e.t * 23)) * (0.35 + 0.65 * e.k);
    e.ctx.drawImage(graded(e, (g) => {
      g.globalCompositeOperation = "color"; g.fillStyle = "#19d3ff"; g.fillRect(0, 0, e.W, e.H);
      g.globalCompositeOperation = "screen"; g.fillStyle = "rgba(40,120,200,0.35)"; g.fillRect(0, 0, e.W, e.H);
      g.globalCompositeOperation = "source-over"; g.fillStyle = "rgba(0,20,40,0.35)";
      const step = 6 * e.u;
      for (let y = (e.t * 30) % step; y < e.H; y += step) g.fillRect(0, y, e.W, step * 0.4);
    }), Math.sin(e.t * 31) > 0.93 ? 8 * e.u : 0, 0);
    e.ctx.restore();
  },
  silhouette: (e) => {
    glow(e, "190,120,255", [1.07, 1.04], 0.8 * e.k, "lighter");
    e.ctx.save();
    e.ctx.globalAlpha = 0.5 + 0.5 * e.k;
    e.ctx.drawImage(graded(e, (g) => { g.fillStyle = "#07040f"; g.fillRect(0, 0, e.W, e.H); }), 0, 0);
    e.ctx.restore();
  },
  /* Arrière-plans */
  "flou-fond": (e) => {
    const soft = blurred(e, 6 + 14 * e.k, 3);
    e.ctx.drawImage(soft, 0, 0, e.W, e.H);
    person(e);
  },
  "fond-nb": (e) => { wash(e, "saturation", "#000", e.k); person(e); },
  projecteur: (e) => {
    const b = e.body!.box;
    const cx = b.x + b.w / 2, cy = b.y + b.h * 0.4;
    const g = e.ctx.createRadialGradient(cx, cy, b.w * 0.5, cx, cy, Math.max(e.W, e.H) * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,10,${0.9 * e.k})`);
    wash(e, "source-over", g);
    e.ctx.save();
    e.ctx.globalCompositeOperation = "screen";
    const beam = e.ctx.createLinearGradient(cx, 0, cx, b.y + b.h);
    beam.addColorStop(0, `rgba(255,245,210,${0.5 * e.k})`); beam.addColorStop(1, "rgba(255,245,210,0)");
    e.ctx.fillStyle = beam;
    e.ctx.beginPath(); e.ctx.moveTo(cx - e.W * 0.05, 0); e.ctx.lineTo(cx + e.W * 0.05, 0); e.ctx.lineTo(b.x + b.w * 1.15, b.y + b.h); e.ctx.lineTo(b.x - b.w * 0.15, b.y + b.h); e.ctx.fill();
    e.ctx.restore();
    person(e);
  },
  "decor-sunset": (e) => decor(e, "sunset"),
  "decor-espace": (e) => decor(e, "espace"),
  "decor-neon": (e) => decor(e, "neon"),
  "decor-ville": (e) => decor(e, "ville"),
  "decor-aurore": (e) => decor(e, "aurore"),
  "decor-plage": (e) => decor(e, "plage"),
  /* Visage */
  "beaute-naturelle": (e) => { smooth(e, 0.55 * e.k); blush(e, "255,120,130", 0.12 * e.k); },
  "peau-lisse": (e) => { smooth(e, 0.9 * e.k); const f = e.face!; e.ctx.save(); e.ctx.globalCompositeOperation = "soft-light"; dot(e.ctx, f.cx, f.cy + f.span * 0.3, f.span * 1.6, "255,235,220", 0.5 * e.k); e.ctx.restore(); },
  eclat: (e) => {
    const f = e.face!;
    smooth(e, 0.3 * e.k);
    e.ctx.save();
    e.ctx.globalCompositeOperation = "soft-light";
    dot(e.ctx, f.cx, f.cy + f.span * 0.25, f.span * 2, "255,240,215", 0.85 * e.k);
    e.ctx.globalCompositeOperation = "screen";
    for (const p of [f.cheekL, f.cheekR, { x: f.nose.x, y: f.nose.y - f.span * 0.25 }]) dot(e.ctx, p.x, p.y - f.span * 0.12, f.span * 0.22, "255,250,235", 0.3 * e.k);
    e.ctx.restore();
  },
  "rouge-levres": (e) => lipstick(e, "200,15,55", 0.7 * e.k),
  maquillage: (e) => {
    const f = e.face!;
    smooth(e, 0.4 * e.k);
    lipstick(e, "190,20,80", 0.65 * e.k);
    blush(e, "255,90,130", 0.2 * e.k);
    e.ctx.save();
    e.ctx.globalCompositeOperation = "multiply";
    for (const p of [f.eyeL, f.eyeR]) {
      e.ctx.save();
      e.ctx.translate(p.x, p.y - f.span * 0.1); e.ctx.rotate(f.angle); e.ctx.scale(1, 0.5);
      dot(e.ctx, 0, 0, f.span * 0.34, "150,60,190", 0.55 * e.k);
      e.ctx.restore();
    }
    e.ctx.restore();
  },
  paillettes: (e) => {
    const f = e.face!;
    const c = e.ctx;
    c.save();
    c.globalCompositeOperation = "lighter";
    [f.cheekL, f.cheekR].forEach((p, s) => {
      for (let i = 0; i < 26; i++) {
        const a = rnd(i + s * 50) * TAU, r = Math.sqrt(rnd(i + 7 + s * 50)) * f.span * 0.36;
        const tw = Math.abs(Math.sin(e.t * 4 + i * 2.3));
        c.fillStyle = `rgba(${i % 3 === 0 ? "255,220,150" : i % 3 === 1 ? "255,170,220" : "200,220,255"},${tw * e.k})`;
        star(c, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.7, f.span * (0.02 + 0.045 * tw), 4, 0.25, i);
      }
    });
    c.restore();
  },
  "yeux-lumineux": (e) => {
    const f = e.face!;
    const c = e.ctx;
    c.save();
    c.globalCompositeOperation = "lighter";
    const pulse = 0.8 + 0.2 * Math.sin(e.t * 5);
    for (const p of [f.eyeL, f.eyeR]) {
      dot(c, p.x, p.y, f.span * 0.5 * pulse, "60,180,255", 0.6 * e.k);
      dot(c, p.x, p.y, f.span * 0.17, "230,250,255", e.k);
      c.fillStyle = `rgba(200,240,255,${0.8 * e.k})`;
      star(c, p.x, p.y, f.span * 0.55 * pulse, 4, 0.05, f.angle);
    }
    c.restore();
  },
  "yeux-laser": (e) => {
    const f = e.face!;
    const c = e.ctx;
    const far = Math.max(e.W, e.H) * 1.5;
    const dir = f.angle + Math.PI / 2 + Math.sin(e.t * 1.3) * 0.25;
    for (const p of [f.eyeL, f.eyeR]) {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.lineCap = "round";
      const x1 = p.x + Math.cos(dir) * far, y1 = p.y + Math.sin(dir) * far;
      for (const [w, col] of [[f.span * 0.2, `rgba(255,30,30,${0.35 * e.k})`], [f.span * 0.09, `rgba(255,80,60,${0.8 * e.k})`], [f.span * 0.03, `rgba(255,255,255,${e.k})`]] as const) {
        c.strokeStyle = col; c.lineWidth = w * (0.9 + 0.1 * Math.sin(e.t * 40));
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(x1, y1); c.stroke();
      }
      dot(c, p.x, p.y, f.span * 0.3, "255,60,40", 0.9 * e.k);
      c.restore();
    }
  },
  "gros-yeux": (e) => { const f = e.face!; for (const p of [f.eyeL, f.eyeR]) magnify(e, p, f.span * 0.4, 1 + 0.6 * e.k); },
  "grande-bouche": (e) => { const f = e.face!; magnify(e, f.mouth, f.span * 0.62, 1 + 0.6 * e.k); },
  "couronne-royale": (e) => onFace(e, (c, s) => {
    const top = -s * 1.0;
    const g = c.createLinearGradient(0, top - s * 0.7, 0, top);
    g.addColorStop(0, "#fff0a0"); g.addColorStop(0.5, "#f5c542"); g.addColorStop(1, "#b8860b");
    c.fillStyle = g;
    c.shadowColor = "rgba(255,200,60,0.8)"; c.shadowBlur = s * 0.12;
    c.beginPath();
    c.moveTo(-s * 0.8, top);
    [-0.8, -0.4, 0, 0.4, 0.8].forEach((x, i) => { c.lineTo(s * x, top - s * (i % 2 ? 0.48 : 0.68)); if (i < 4) c.lineTo(s * (x + 0.2), top - s * 0.24); });
    c.lineTo(s * 0.8, top); c.closePath(); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = "#8a5a00"; c.fillRect(-s * 0.8, top - s * 0.1, s * 1.6, s * 0.1);
    [["#e0115f", 0], ["#1e90ff", -0.4], ["#1e90ff", 0.4]].forEach(([col, x]) => { c.fillStyle = col as string; c.beginPath(); c.arc(s * (x as number), top - s * 0.05, s * 0.055, 0, TAU); c.fill(); });
    c.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(e.t * 5)})`;
    star(c, s * 0.4, top - s * 0.5, s * 0.1, 4, 0.2, e.t);
  }),
  "couronne-fleurs": (e) => onFace(e, (c, s) => {
    for (let i = 0; i < 9; i++) {
      const p = i / 8 - 0.5;
      const x = p * s * 1.9, y = -s * (1.0 - p * p * 1.1);
      const r = s * (0.17 + 0.03 * Math.sin(i * 2.1));
      c.fillStyle = "#2f8f4e";
      c.beginPath(); c.ellipse(x - r * 0.9, y + r * 0.4, r * 0.7, r * 0.3, 0.6, 0, TAU); c.fill();
      c.fillStyle = ["#ff6fa5", "#ffd166", "#ffffff", "#c084fc"][i % 4]!;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + e.t * 0.3;
        c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.32, a, 0, TAU); c.fill();
      }
      c.fillStyle = "#ffb703";
      c.beginPath(); c.arc(x, y, r * 0.3, 0, TAU); c.fill();
    }
  }),
  "lunettes-soleil": (e) => glasses(e, false),
  "lunettes-coeur": (e) => glasses(e, true),
  chat: (e) => ears(e, "chat"),
  lapin: (e) => ears(e, "lapin"),
  "masque-or": (e) => onFace(e, (c, s) => {
    const g = c.createLinearGradient(-s, -s * 0.4, s, s * 0.4);
    g.addColorStop(0, "#b8860b"); g.addColorStop(0.5, "#ffe08a"); g.addColorStop(1, "#b8860b");
    c.fillStyle = g;
    c.shadowColor = "rgba(0,0,0,0.5)"; c.shadowBlur = s * 0.08;
    c.beginPath();
    c.moveTo(-s * 1.05, -s * 0.12);
    c.bezierCurveTo(-s * 0.8, -s * 0.6, -s * 0.2, -s * 0.5, 0, -s * 0.28);
    c.bezierCurveTo(s * 0.2, -s * 0.5, s * 0.8, -s * 0.6, s * 1.05, -s * 0.12);
    c.bezierCurveTo(s * 0.9, s * 0.4, s * 0.25, s * 0.42, 0, s * 0.14);
    c.bezierCurveTo(-s * 0.25, s * 0.42, -s * 0.9, s * 0.4, -s * 1.05, -s * 0.12);
    for (const x of [-s / 2, s / 2]) { c.moveTo(x + s * 0.24, 0); c.ellipse(x, 0, s * 0.24, s * 0.13, 0, 0, TAU, true); }
    c.fill("evenodd");
    c.shadowBlur = 0;
    c.fillStyle = "#c0154a";
    c.beginPath(); c.arc(0, -s * 0.36, s * 0.07, 0, TAU); c.fill();
    c.fillStyle = "#ff6fa5";
    for (let i = 0; i < 3; i++) { c.save(); c.translate(0, -s * 0.4); c.rotate(-0.5 + i * 0.5); c.beginPath(); c.ellipse(0, -s * 0.45, s * 0.07, s * 0.4, 0, 0, TAU); c.fill(); c.restore(); }
  }),
  moustache: (e) => {
    const f = e.face!;
    const c = e.ctx;
    const s = f.span;
    c.save();
    c.translate((f.nose.x + f.mouth.x) / 2, f.nose.y + (f.mouth.y - f.nose.y) * 0.5);
    c.rotate(f.angle);
    c.fillStyle = "#1b120c";
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(0, -s * 0.03);
      c.bezierCurveTo(side * s * 0.25, -s * 0.16, side * s * 0.5, s * 0.04, side * s * 0.66, -s * 0.12);
      c.bezierCurveTo(side * s * 0.5, s * 0.18, side * s * 0.2, s * 0.12, 0, s * 0.05);
      c.fill();
    }
    c.restore();
  },
  peinture: (e) => {
    const f = e.face!;
    const c = e.ctx;
    const cols = ["#ffffff", "#ffd166", "#ff5fa8", "#5ad1ff"];
    c.save();
    c.globalAlpha = 0.4 + 0.6 * e.k;
    [f.eyeL, f.eyeR].forEach((p, s) => {
      const side = s ? 1 : -1;
      for (let i = 0; i < 7; i++) {
        const a = f.angle + (side > 0 ? 0 : Math.PI) + side * (-0.9 + i * 0.3);
        c.fillStyle = cols[i % 4]!;
        c.beginPath(); c.arc(p.x + Math.cos(a) * f.span * 0.42, p.y + Math.sin(a) * f.span * 0.42 + f.span * 0.05, f.span * (0.035 + 0.01 * (i % 2)), 0, TAU); c.fill();
      }
    });
    for (let i = 0; i < 5; i++) {
      c.fillStyle = cols[(i + 1) % 4]!;
      c.beginPath(); c.arc(f.cx + (i - 2) * f.span * 0.14, f.cy - f.span * (0.62 - Math.abs(i - 2) * 0.05), f.span * 0.04, 0, TAU); c.fill();
    }
    c.strokeStyle = "#ffffff"; c.lineWidth = f.span * 0.035; c.lineCap = "round";
    c.beginPath(); c.moveTo(f.nose.x, f.nose.y - f.span * 0.55); c.lineTo(f.nose.x, f.nose.y - f.span * 0.12); c.stroke();
    c.restore();
  },
  "etoiles-tete": (e) => {
    const f = e.face!;
    const c = e.ctx;
    const draw = (front: boolean) => {
      for (let i = 0; i < 7; i++) {
        const a = e.t * 2.4 + (i / 7) * TAU;
        if ((Math.sin(a) > 0) !== front) continue;
        c.fillStyle = `rgba(255,${200 + (i % 2) * 40},90,${0.5 + 0.5 * e.k})`;
        star(c, f.top.x + Math.cos(a) * f.span * 1.05, f.top.y - f.span * 0.2 + Math.sin(a) * f.span * 0.22, f.span * (0.12 + 0.04 * Math.sin(a)), 5, 0.45, a);
      }
    };
    c.save(); c.shadowColor = "rgba(255,220,100,0.9)"; c.shadowBlur = 12 * e.u; draw(false); draw(true); c.restore();
  },
  "souffle-feu": (e) => {
    const f = e.face!;
    if (f.mouthOpen < 0.22) return;
    const c = e.ctx;
    const dir = f.angle + Math.PI / 2;
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 60; i++) {
      const p = (rnd(i + 3) + e.t * (0.9 + rnd(i) * 0.8)) % 1;
      const spread = (rnd(i + 9) - 0.5) * 0.8 * p;
      const dist = p * f.span * 4.5;
      const x = f.mouth.x + Math.cos(dir + spread) * dist, y = f.mouth.y + Math.sin(dir + spread) * dist;
      dot(c, x, y, f.span * (0.12 + p * 0.45), p < 0.25 ? "255,240,170" : p < 0.6 ? "255,140,30" : "210,40,15", (1 - p) * 0.6 * e.k * Math.min(1, f.mouthOpen * 2.5));
    }
    c.restore();
  },
  bisous: (e) => {
    const f = e.face!;
    if (f.mouthOpen < 0.22) return;
    const c = e.ctx;
    c.save();
    for (let i = 0; i < 16; i++) {
      const p = (rnd(i + 4) + e.t * (0.35 + rnd(i) * 0.3)) % 1;
      const a = -Math.PI / 2 + (rnd(i + 14) - 0.5) * 2.2;
      c.globalAlpha = (1 - p) * (0.4 + 0.6 * e.k);
      c.fillStyle = i % 2 ? "#ff2d78" : "#ff7ab0";
      heart(c, f.mouth.x + Math.cos(a) * p * f.span * 3, f.mouth.y + Math.sin(a) * p * f.span * 3.4, f.span * (0.1 + p * 0.22));
    }
    c.restore();
  },
  /* Effets spéciaux */
  feu: (e) => { wash(e, "soft-light", "rgba(255,90,0,0.5)", e.k); flames(e, -0.05 * e.W, 1.05 * e.W, e.H * 1.02, e.H * 0.55, 110, 10, false, 1.7); },
  braises: (e) => {
    e.ctx.save(); e.ctx.globalCompositeOperation = "lighter";
    drift(e, 70, 21, { speed: [0.08, 0.3], dir: -1, sway: 0.04, size: [2, 6] }, (x, y, s, i) => dot(e.ctx, x, y, s * 2.4, i % 3 ? "255,150,40" : "255,220,140", (0.4 + 0.6 * Math.abs(Math.sin(e.t * 5 + i))) * e.k));
    e.ctx.restore();
  },
  eclairs: (e) => {
    const f = Math.floor(e.t * 9);
    const on = rnd(f * 3.1) > 0.45;
    if (!on) return;
    wash(e, "screen", `rgba(170,200,255,${0.16 * e.k})`);
    for (let i = 0; i < 2; i++) {
      const x0 = rnd(f + i * 9) * e.W, x1 = x0 + (rnd(f * 2 + i) - 0.5) * e.W * 0.7;
      const yEnd = e.H * (0.55 + rnd(f * 5 + i) * 0.45);
      bolt(e.ctx, x0, 0, x1, yEnd, f * 17 + i * 5, 3 * e.u, "120,170,255", e.k);
      bolt(e.ctx, lerp(x0, x1, 0.45), yEnd * 0.45, x1 + (rnd(f + i + 3) - 0.5) * e.W * 0.4, yEnd * 0.8, f * 23 + i, 1.6 * e.u, "120,170,255", 0.8 * e.k);
    }
  },
  explosion: (e) => {
    const p = (e.t * 0.8) % 1;
    const c = e.ctx, cx = e.W / 2, cy = e.H / 2, far = Math.max(e.W, e.H);
    if (p < 0.12) wash(e, "screen", `rgba(255,240,210,${(1 - p / 0.12) * 0.85 * e.k})`);
    c.save();
    c.globalCompositeOperation = "lighter";
    dot(c, cx, cy, far * (0.15 + p * 0.5), "255,150,50", (1 - p) * 0.7 * e.k);
    c.strokeStyle = `rgba(255,230,190,${(1 - p) * e.k})`;
    c.lineWidth = (1 - p) * 26 * e.u + 2;
    c.beginPath(); c.arc(cx, cy, p * far * 0.75, 0, TAU); c.stroke();
    c.lineCap = "round";
    for (let i = 0; i < 28; i++) {
      const a = rnd(i + 2) * TAU, r0 = p * far * (0.25 + rnd(i + 30) * 0.6);
      c.strokeStyle = `rgba(255,${180 + rnd(i) * 70},90,${(1 - p) * e.k})`;
      c.lineWidth = (2 + rnd(i + 5) * 4) * e.u;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * (r0 + far * 0.06), cy + Math.sin(a) * (r0 + far * 0.06)); c.stroke();
    }
    c.restore();
  },
  fumee: (e) => {
    for (let i = 0; i < 16; i++) {
      const p = (rnd(i + 2) + e.t * (0.05 + rnd(i) * 0.07)) % 1;
      const x = (rnd(i + 20) + Math.sin(e.t * 0.5 + i) * 0.08) * e.W;
      dot(e.ctx, x, e.H * (1.1 - p * 1.2), (0.22 + p * 0.35) * e.W, i % 2 ? "40,40,48" : "90,90,100", (1 - p) * 0.55 * e.k);
    }
  },
  brouillard: (e) => {
    e.ctx.save(); e.ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 8; i++) {
      const cx = (((rnd(i + 3) + e.t * (0.02 + rnd(i + 9) * 0.03)) % 1.4) - 0.2) * e.W;
      dot(e.ctx, cx, (0.3 + rnd(i + 20) * 0.7) * e.H, (0.35 + rnd(i + 40) * 0.35) * Math.max(e.W, e.H), "225,228,240", 0.34 * e.k);
    }
    e.ctx.restore();
  },
  etoiles: (e) => {
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 46; i++) {
      const tw = Math.abs(Math.sin(e.t * (1.5 + rnd(i) * 2.5) + i * 3));
      c.fillStyle = `rgba(${i % 4 ? "255,255,255" : "255,225,150"},${tw * e.k})`;
      star(c, rnd(i + 11) * e.W, rnd(i + 37) * e.H, (6 + rnd(i + 5) * 16) * e.u * (0.4 + tw), 4, 0.14, 0);
    }
    c.restore();
  },
  filantes: (e) => {
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const p = (rnd(i + 2) + e.t * (0.22 + rnd(i) * 0.2)) % 1;
      const cycle = Math.floor(rnd(i + 2) + e.t * (0.22 + rnd(i) * 0.2));
      const x = (rnd(i * 7 + cycle) * 1.2 + p * -0.6) * e.W + e.W * 0.2, y = (rnd(i * 13 + cycle) * 0.5 + p * 0.5) * e.H;
      const len = e.W * 0.22;
      const g = c.createLinearGradient(x, y, x + len, y - len * 0.8);
      g.addColorStop(0, `rgba(255,255,255,${Math.sin(p * Math.PI) * e.k})`); g.addColorStop(1, "rgba(160,200,255,0)");
      c.strokeStyle = g; c.lineWidth = 3 * e.u;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y - len * 0.8); c.stroke();
      dot(c, x, y, 9 * e.u, "255,255,255", Math.sin(p * Math.PI) * e.k);
    }
    c.restore();
  },
  lucioles: (e) => {
    e.ctx.save(); e.ctx.globalCompositeOperation = "lighter";
    drift(e, 54, 5, { speed: [0.03, 0.1], dir: -1, sway: 0.05, size: [4, 14] }, (x, y, s, i) =>
      dot(e.ctx, x, y, s * 2, i % 3 === 0 ? "190,150,255" : i % 3 === 1 ? "120,190,255" : "255,235,180", (0.3 + 0.7 * Math.abs(Math.sin(e.t * 2 + i))) * e.k));
    e.ctx.restore();
  },
  magie: (e) => {
    const c = e.ctx, cx = e.W / 2, cy = e.H / 2;
    c.save(); c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 120; i++) {
      const p = (i / 120 + e.t * 0.12) % 1;
      const a = p * TAU * 3 + e.t * 1.2 + (i % 2) * Math.PI;
      const r = p * Math.min(e.W, e.H) * 0.62;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 1.25;
      const tw = Math.abs(Math.sin(e.t * 6 + i));
      dot(c, x, y, (5 + 10 * p) * e.u, i % 2 ? "190,130,255" : "110,210,255", 0.55 * e.k);
      if (i % 6 === 0) { c.fillStyle = `rgba(255,255,255,${tw * e.k})`; star(c, x, y, (8 + 12 * p) * e.u * tw, 4, 0.15, 0); }
    }
    c.restore();
  },
  portail: (e) => {
    const c = e.ctx, cx = e.W / 2, cy = e.H * 0.5, R = Math.min(e.W, e.H) * 0.36;
    c.save();
    const inner = c.createRadialGradient(cx, cy, 0, cx, cy, R);
    inner.addColorStop(0, `rgba(10,0,40,${0.85 * e.k})`); inner.addColorStop(0.75, `rgba(80,20,180,${0.55 * e.k})`); inner.addColorStop(1, "rgba(80,20,180,0)");
    c.fillStyle = inner; c.beginPath(); c.ellipse(cx, cy, R, R * 1.25, 0, 0, TAU); c.fill();
    c.globalCompositeOperation = "lighter";
    c.lineCap = "round";
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * TAU + e.t * (1.6 + (i % 3) * 0.5);
      const r = R * (0.96 + 0.07 * Math.sin(e.t * 5 + i * 1.9));
      c.strokeStyle = `rgba(${i % 2 ? "120,220,255" : "210,130,255"},${0.85 * e.k})`;
      c.lineWidth = (3 + (i % 4) * 2) * e.u;
      c.beginPath(); c.ellipse(cx, cy, r, r * 1.25, 0, a, a + 0.24); c.stroke();
    }
    for (let i = 0; i < 30; i++) {
      const p = 1 - ((rnd(i + 6) + e.t * 0.5) % 1);
      const a = rnd(i + 60) * TAU + e.t * 2;
      dot(c, cx + Math.cos(a) * R * p, cy + Math.sin(a) * R * 1.25 * p, 7 * e.u, "220,200,255", (1 - p) * e.k + 0.1);
    }
    c.restore();
  },
  hologramme: (e) => {
    wash(e, "color", "#19c8ff", 0.55 * e.k);
    wash(e, "screen", "rgba(20,90,160,0.3)", e.k);
    const step = Math.max(4, 6 * e.u);
    e.ctx.fillStyle = `rgba(0,15,35,${0.35 * e.k})`;
    for (let y = (e.t * 36) % step; y < e.H; y += step) e.ctx.fillRect(0, y, e.W, step * 0.4);
    const band = ((e.t * 0.5) % 1) * e.H;
    const g = e.ctx.createLinearGradient(0, band - e.H * 0.08, 0, band);
    g.addColorStop(0, "rgba(150,240,255,0)"); g.addColorStop(1, `rgba(150,240,255,${0.3 * e.k})`);
    e.ctx.fillStyle = g; e.ctx.fillRect(0, band - e.H * 0.08, e.W, e.H * 0.08);
    if (Math.sin(e.t * 17) > 0.9) { const y = rnd(Math.floor(e.t * 20)) * e.H; e.ctx.drawImage(e.ctx.canvas, 0, y, e.W, e.H * 0.06, 14 * e.u * e.k, y, e.W, e.H * 0.06); }
  },
  vitesse: (e) => {
    const c = e.ctx, cx = e.W / 2, cy = e.H / 2, far = Math.hypot(e.W, e.H) / 2;
    const f = Math.floor(e.t * 20);
    c.save(); c.globalCompositeOperation = "screen"; c.lineCap = "round";
    for (let i = 0; i < 70; i++) {
      const a = rnd(i + f * 0.37) * TAU;
      const r0 = far * (0.45 + rnd(i * 3 + f) * 0.3);
      c.strokeStyle = `rgba(255,255,255,${(0.25 + rnd(i + f) * 0.6) * e.k})`;
      c.lineWidth = (1 + rnd(i * 5 + f) * 5) * e.u;
      c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * far * 1.1, cy + Math.sin(a) * far * 1.1); c.stroke();
    }
    c.restore();
  },
  energie: (e) => {
    const f = Math.floor(e.t * 14);
    const m = 14 * e.u;
    const pts: [number, number][] = [[m, m], [e.W - m, m], [e.W - m, e.H - m], [m, e.H - m], [m, m]];
    for (let i = 0; i < 4; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      bolt(e.ctx, a[0], a[1], b[0], b[1], f * 7 + i * 31, 2.2 * e.u, "110,190,255", (0.55 + 0.45 * rnd(f + i)) * e.k);
    }
    const g = e.ctx.createRadialGradient(e.W / 2, e.H / 2, Math.min(e.W, e.H) * 0.35, e.W / 2, e.H / 2, Math.max(e.W, e.H) * 0.7);
    g.addColorStop(0, "rgba(80,150,255,0)"); g.addColorStop(1, `rgba(80,150,255,${0.3 * e.k})`);
    wash(e, "screen", g);
  },
  artifice: (e) => {
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "lighter";
    for (let b = 0; b < 4; b++) {
      const clock = e.t * 0.6 + b * 0.27;
      const cycle = Math.floor(clock), p = clock - cycle;
      const cx = (0.15 + rnd(cycle * 7 + b * 13) * 0.7) * e.W, cy = (0.12 + rnd(cycle * 11 + b * 5) * 0.4) * e.H;
      const hue = Math.floor(rnd(cycle * 3 + b) * 360);
      if (p < 0.25) { dot(c, cx, lerp(e.H, cy, p / 0.25), 7 * e.u, "255,240,200", e.k); continue; }
      const q = (p - 0.25) / 0.75;
      const R = Math.min(e.W, e.H) * 0.3 * (1 - (1 - q) * (1 - q));
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * TAU + rnd(i + b) * 0.2, rr = R * (0.55 + rnd(i * 3 + b) * 0.45);
        c.fillStyle = `hsla(${hue + (i % 3) * 25},100%,${70 - q * 20}%,${(1 - q) * e.k})`;
        c.beginPath(); c.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr + q * q * e.H * 0.06, (4.5 - q * 3) * e.u, 0, TAU); c.fill();
      }
      dot(c, cx, cy, R * 1.2, "255,255,255", (1 - q) * 0.2 * e.k);
    }
    c.restore();
  },
  lasers: (e) => {
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "lighter"; c.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const ox = (i % 2 ? 0.15 : 0.85) * e.W;
      const a = Math.PI / 2 + Math.sin(e.t * (0.8 + i * 0.13) + i * 1.7) * 1.1;
      const x1 = ox + Math.cos(a) * e.H * 1.6, y1 = Math.sin(a) * e.H * 1.6;
      const rgb = ["255,40,120", "60,255,140", "70,170,255", "200,90,255"][i % 4]!;
      c.strokeStyle = `rgba(${rgb},${0.28 * e.k})`; c.lineWidth = 12 * e.u;
      c.beginPath(); c.moveTo(ox, 0); c.lineTo(x1, y1); c.stroke();
      c.strokeStyle = `rgba(255,255,255,${0.8 * e.k})`; c.lineWidth = 2 * e.u;
      c.beginPath(); c.moveTo(ox, 0); c.lineTo(x1, y1); c.stroke();
    }
    c.restore();
  },
  disco: (e) => {
    const c = e.ctx;
    const hue = (e.t * 90) % 360;
    wash(e, "soft-light", `hsla(${hue},100%,55%,${0.55 * e.k})`);
    c.save(); c.globalCompositeOperation = "screen";
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + Math.sin(e.t * 1.2 + i * 1.1) * 0.9;
      const g = c.createLinearGradient(e.W / 2, 0, e.W / 2 + Math.cos(a) * e.H, Math.sin(a) * e.H);
      g.addColorStop(0, `hsla(${(hue + i * 60) % 360},100%,65%,${0.45 * e.k})`); g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.beginPath(); c.moveTo(e.W / 2, 0);
      c.lineTo(e.W / 2 + Math.cos(a - 0.09) * e.H * 1.5, Math.sin(a - 0.09) * e.H * 1.5);
      c.lineTo(e.W / 2 + Math.cos(a + 0.09) * e.H * 1.5, Math.sin(a + 0.09) * e.H * 1.5); c.fill();
    }
    for (let i = 0; i < 40; i++) {
      const x = (rnd(i + 2) + e.t * 0.05 * (i % 2 ? 1 : -1) + 1) % 1, y = (rnd(i + 70) + e.t * 0.03) % 1;
      dot(c, x * e.W, y * e.H, 9 * e.u, "255,255,255", 0.6 * e.k * Math.abs(Math.sin(e.t * 3 + i)));
    }
    c.restore();
  },
  "glitch-pro": (e) => {
    const f = Math.floor(e.t * 16);
    const s = snap(e);
    const c = e.ctx;
    c.save();
    c.globalCompositeOperation = "lighten";
    c.globalAlpha = 0.5 * e.k;
    c.drawImage(s, 10 * e.u * e.k, 0);
    c.drawImage(s, -10 * e.u * e.k, 0);
    c.restore();
    if ((e.t * 1.8) % 1 < 0.5) for (let i = 0; i < 8; i++) {
      const y = Math.floor(rnd(f * 7 + i) * e.H), h = Math.max(4, Math.floor(rnd(f * 11 + i) * e.H * 0.07));
      c.drawImage(s, 0, y, e.W, h, (rnd(f * 13 + i) - 0.5) * e.W * 0.2 * e.k, y, e.W, h);
    }
    wash(e, "screen", `rgba(255,0,80,${0.1 * e.k})`);
  },
  /* Animation */
  neige: (e) => {
    drift(e, 90, 31, { speed: [0.05, 0.16], dir: 1, sway: 0.03, size: [3, 9] }, (x, y, s, i) => dot(e.ctx, x, y, s * 1.3, "255,255,255", (0.5 + 0.5 * rnd(i)) * e.k));
  },
  pluie: (e) => {
    const c = e.ctx;
    wash(e, "multiply", `rgba(120,140,170,${0.35 * e.k})`);
    c.save(); c.strokeStyle = `rgba(210,225,255,${0.5 * e.k})`; c.lineCap = "round";
    drift(e, 130, 41, { speed: [0.9, 1.7], dir: 1, sway: 0, size: [14, 34] }, (x, y, s, i) => {
      c.lineWidth = (1 + rnd(i) * 1.5) * e.u;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - s * 0.25, y + s); c.stroke();
    });
    c.restore();
  },
  confettis: (e) => {
    const c = e.ctx;
    drift(e, 90, 51, { speed: [0.12, 0.34], dir: 1, sway: 0.05, size: [8, 18] }, (x, y, s, i) => {
      c.save(); c.translate(x, y); c.rotate(e.t * (2 + rnd(i) * 4) + i);
      c.globalAlpha = 0.4 + 0.6 * e.k;
      c.fillStyle = ["#ff5fa8", "#ffd166", "#5ad1ff", "#8dff7a", "#c084fc", "#ffffff"][i % 6]!;
      c.fillRect(-s / 2, -s / 4 * Math.abs(Math.cos(e.t * 3 + i)), s, (s / 2) * Math.abs(Math.cos(e.t * 3 + i)) + 1);
      c.restore();
    });
  },
  bulles: (e) => {
    const c = e.ctx;
    drift(e, 34, 61, { speed: [0.04, 0.12], dir: -1, sway: 0.05, size: [16, 54] }, (x, y, s) => {
      c.save();
      c.globalAlpha = 0.35 + 0.65 * e.k;
      const g = c.createRadialGradient(x, y, s * 0.55, x, y, s);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.85, "rgba(190,230,255,0.35)"); g.addColorStop(1, "rgba(255,190,255,0.75)");
      c.fillStyle = g; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
      c.fillStyle = "rgba(255,255,255,0.85)";
      c.beginPath(); c.ellipse(x - s * 0.4, y - s * 0.45, s * 0.2, s * 0.1, -0.7, 0, TAU); c.fill();
      c.restore();
    });
  },
  petales: (e) => {
    const c = e.ctx;
    drift(e, 46, 71, { speed: [0.07, 0.2], dir: 1, sway: 0.07, size: [12, 28] }, (x, y, s, i) => {
      c.save(); c.translate(x, y); c.rotate(e.t * (0.8 + rnd(i) * 1.5) + i);
      c.globalAlpha = 0.4 + 0.6 * e.k;
      const g = c.createLinearGradient(-s, 0, s, 0);
      g.addColorStop(0, "#ffd1e0"); g.addColorStop(1, i % 2 ? "#ff5f93" : "#ff8fb4");
      c.fillStyle = g;
      c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.75, s, 0); c.quadraticCurveTo(0, s * 0.75, -s, 0); c.fill();
      c.restore();
    });
  },
  papillons: (e) => {
    const c = e.ctx;
    c.save(); c.globalAlpha = 0.4 + 0.6 * e.k;
    for (let i = 0; i < 12; i++) {
      const p = (rnd(i + 3) + e.t * (0.05 + rnd(i) * 0.06)) % 1;
      const x = (i % 2 ? p : 1 - p) * 1.2 - 0.1 + Math.sin(e.t * 1.3 + i) * 0.04;
      const y = rnd(i + 20) * 0.85 + 0.05 + Math.sin(e.t * 2.1 + i * 2) * 0.05;
      butterfly(c, x * e.W, y * e.H, (22 + rnd(i + 9) * 26) * e.u, 0.25 + 0.75 * Math.abs(Math.sin(e.t * 9 + i)), [280, 200, 320, 40][i % 4]!, (i % 2 ? 1 : -1) * 0.6);
    }
    c.restore();
  },
  "coeurs-flottants": (e) => {
    const c = e.ctx;
    drift(e, 26, 81, { speed: [0.08, 0.2], dir: -1, sway: 0.04, size: [16, 44] }, (x, y, s, i, p) => {
      c.globalAlpha = Math.min(1, (1 - p) * 2.5) * (0.4 + 0.6 * e.k);
      c.fillStyle = i % 3 === 0 ? "#b06bff" : i % 3 === 1 ? "#ff2d78" : "#ff7ab0";
      heart(c, x, y, s);
    });
    c.globalAlpha = 1;
  },
  "zoom-vivant": (e) => {
    const s = snap(e);
    const z = 1 + (0.06 + 0.1 * e.k) * (0.5 - 0.5 * Math.cos(e.t * 0.9));
    const c = e.ctx;
    c.save();
    c.translate(e.W / 2 + Math.sin(e.t * 0.6) * e.W * 0.015 * e.k, e.H / 2 + Math.cos(e.t * 0.45) * e.H * 0.012 * e.k);
    c.rotate(Math.sin(e.t * 0.5) * 0.012 * e.k);
    c.scale(z + 0.04, z + 0.04);
    c.drawImage(s, -e.W / 2, -e.H / 2);
    c.restore();
    dot(c, e.W * (0.3 + 0.4 * (0.5 + 0.5 * Math.sin(e.t * 0.4))), e.H * 0.2, e.W * 0.6, "255,240,210", 0.12 * e.k);
  },
  /* Cinématographique */
  "cine-large": (e) => {
    const g = e.ctx.createLinearGradient(0, 0, 0, e.H);
    g.addColorStop(0, "rgba(0,150,170,0.55)"); g.addColorStop(1, "rgba(255,130,40,0.5)");
    wash(e, "soft-light", g, e.k);
    vignette(e, 0.45 * e.k);
    const bar = e.H * 0.11;
    e.ctx.fillStyle = "#000";
    e.ctx.fillRect(0, 0, e.W, bar); e.ctx.fillRect(0, e.H - bar, e.W, bar);
  },
  flare: (e) => {
    const c = e.ctx;
    const x = e.W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(e.t * 0.5))), y = e.H * 0.28;
    c.save(); c.globalCompositeOperation = "screen";
    dot(c, x, y, e.W * 0.5, "255,235,200", 0.75 * e.k);
    const g = c.createLinearGradient(0, y, e.W, y);
    g.addColorStop(0, "rgba(90,160,255,0)"); g.addColorStop(0.5, `rgba(120,180,255,${0.75 * e.k})`); g.addColorStop(1, "rgba(90,160,255,0)");
    c.fillStyle = g; c.fillRect(0, y - 5 * e.u, e.W, 10 * e.u);
    for (let i = 1; i <= 5; i++) {
      const px = lerp(x, e.W - x, i / 4), py = lerp(y, e.H - y, i / 4);
      dot(c, px, py, (30 + i * 16) * e.u, i % 2 ? "255,150,90" : "120,220,255", 0.3 * e.k);
    }
    c.restore();
  },
  "vieux-film": (e) => {
    wash(e, "color", "#8a6a3a", 0.85 * e.k);
    wash(e, "source-over", `rgba(0,0,0,${(0.06 + 0.06 * rnd(Math.floor(e.t * 18))) * e.k})`);
    const f = Math.floor(e.t * 12);
    e.ctx.strokeStyle = `rgba(255,255,255,${0.35 * e.k})`;
    e.ctx.lineWidth = Math.max(1, e.u);
    for (let i = 0; i < 4; i++) {
      if (rnd(f * 3 + i) < 0.45) continue;
      const x = rnd(f + i * 9) * e.W;
      e.ctx.beginPath(); e.ctx.moveTo(x, 0); e.ctx.lineTo(x + (rnd(f + i) - 0.5) * 8 * e.u, e.H); e.ctx.stroke();
    }
    for (let i = 0; i < 6; i++) if (rnd(f * 5 + i) > 0.6) dot(e.ctx, rnd(f * 2 + i) * e.W, rnd(f * 4 + i) * e.H, (4 + rnd(i) * 10) * e.u, "20,15,10", 0.8 * e.k);
    grain(e, 0.1 * e.k);
    vignette(e, 0.6 * e.k);
  },
  fuites: (e) => {
    e.ctx.save(); e.ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 4; i++) {
      const x = (0.5 + 0.6 * Math.sin(e.t * (0.3 + i * 0.11) + i * 2)) * e.W, y = (i % 2 ? 0.15 : 0.8) * e.H;
      dot(e.ctx, x, y, Math.max(e.W, e.H) * 0.55, ["255,120,40", "255,60,120", "255,200,90", "200,80,255"][i]!, 0.42 * e.k);
    }
    e.ctx.restore();
  },
  noir: (e) => {
    wash(e, "saturation", "#000", e.k);
    wash(e, "overlay", "rgba(40,40,40,0.55)", e.k);
    grain(e, 0.09 * e.k);
    vignette(e, 0.6 * e.k);
  },
  golden: (e) => {
    wash(e, "soft-light", "rgba(255,150,40,0.75)", e.k);
    e.ctx.save(); e.ctx.globalCompositeOperation = "screen";
    dot(e.ctx, e.W * 0.85, e.H * 0.12, Math.max(e.W, e.H) * 0.75, "255,190,90", 0.6 * e.k);
    e.ctx.restore();
  },
  nuit: (e) => {
    wash(e, "multiply", "rgba(40,70,150,0.85)", e.k);
    wash(e, "soft-light", "rgba(60,120,255,0.5)", e.k);
    vignette(e, 0.65 * e.k, 0.22);
  },
  rayons: (e) => {
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "screen";
    const ox = e.W * 0.12, oy = -e.H * 0.05, far = Math.hypot(e.W, e.H) * 1.2;
    for (let i = 0; i < 9; i++) {
      const a = 0.35 + i * 0.13 + Math.sin(e.t * 0.4 + i) * 0.03;
      const w = 0.025 + 0.02 * Math.abs(Math.sin(e.t * 0.7 + i * 1.3));
      const g = c.createLinearGradient(ox, oy, ox + Math.cos(a) * far, oy + Math.sin(a) * far);
      g.addColorStop(0, `rgba(255,240,200,${0.5 * e.k})`); g.addColorStop(1, "rgba(255,240,200,0)");
      c.fillStyle = g;
      c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + Math.cos(a - w) * far, oy + Math.sin(a - w) * far); c.lineTo(ox + Math.cos(a + w) * far, oy + Math.sin(a + w) * far); c.fill();
    }
    dot(c, ox, oy, e.W * 0.7, "255,240,200", 0.5 * e.k);
    c.restore();
  },
  bokeh: (e) => {
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "screen";
    for (let i = 0; i < 26; i++) {
      const x = (rnd(i + 4) + Math.sin(e.t * 0.2 + i) * 0.03) * e.W, y = (rnd(i + 44) + Math.cos(e.t * 0.17 + i) * 0.03) * e.H;
      const r = (26 + rnd(i + 14) * 70) * e.u;
      const a = (0.1 + 0.16 * Math.abs(Math.sin(e.t * 0.8 + i))) * e.k;
      c.fillStyle = `rgba(${["255,200,120", "255,140,190", "140,200,255", "255,255,220"][i % 4]},${a})`;
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.strokeStyle = `rgba(255,255,255,${a * 0.8})`; c.lineWidth = 1.5 * e.u; c.stroke();
    }
    c.restore();
  },
  reve: (e) => {
    const soft = blurred(e, 10, 3);
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "screen"; c.globalAlpha = 0.6 * e.k;
    c.drawImage(soft, 0, 0, e.W, e.H);
    c.restore();
    wash(e, "soft-light", "rgba(255,190,220,0.4)", e.k);
    vignette(e, 0.25 * e.k);
  },
  vhs: (e) => {
    const s = snap(e);
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "lighten"; c.globalAlpha = 0.45 * e.k;
    c.drawImage(s, 6 * e.u, 0);
    c.restore();
    wash(e, "soft-light", "rgba(255,60,160,0.25)", e.k);
    const step = Math.max(4, Math.round(e.H / 200));
    c.fillStyle = `rgba(0,0,0,${0.24 * e.k})`;
    for (let y = (e.t * 40) % step; y < e.H; y += step) c.fillRect(0, y, e.W, step / 3);
    const band = ((e.t * 0.3) % 1) * e.H;
    c.drawImage(s, 0, band, e.W, e.H * 0.03, 12 * e.u * e.k, band, e.W, e.H * 0.03);
    c.fillStyle = `rgba(255,255,255,${0.07 * e.k})`; c.fillRect(0, band, e.W, e.H * 0.03);
    c.fillStyle = `rgba(255,255,255,${0.85 * e.k})`;
    c.font = `600 ${22 * e.u}px 'Courier New', monospace`; c.textAlign = "left"; c.textBaseline = "top";
    c.fillText("▶ LECTURE", 26 * e.u, 26 * e.u);
  },
  /* Photo et créatifs */
  "miroir-h": (e) => { const s = snap(e); const c = e.ctx; c.save(); c.translate(e.W, 0); c.scale(-1, 1); c.drawImage(s, 0, 0, e.W / 2, e.H, 0, 0, e.W / 2, e.H); c.restore(); },
  "miroir-v": (e) => { const s = snap(e); const c = e.ctx; c.save(); c.translate(0, e.H); c.scale(1, -1); c.drawImage(s, 0, 0, e.W, e.H / 2, 0, 0, e.W, e.H / 2); c.restore(); },
  kaleido: (e) => {
    const s = snap(e);
    const c = e.ctx;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      c.save(); c.translate(e.W / 2, e.H / 2); c.scale(sx, sy);
      c.drawImage(s, e.W * 0.25, e.H * 0.2, e.W / 2, e.H / 2, 0, 0, e.W / 2, e.H / 2);
      c.restore();
    }
  },
  grille4: (e) => grid(e, 2, 2),
  grille6: (e) => grid(e, 2, 3),
  grille9: (e) => grid(e, 3, 3),
  triptyque: (e) => {
    const s = snap(e);
    const c = e.ctx;
    c.fillStyle = "#000"; c.fillRect(0, 0, e.W, e.H);
    const w = e.W / 3;
    for (let i = 0; i < 3; i++) {
      const dy = (i - 1) * e.H * 0.03 * Math.sin(e.t * 1.2);
      c.drawImage(s, e.W / 2 - w / 2 + (i - 1) * w * 0.25, 0, w, e.H, i * w + 3 * e.u, dy, w - 6 * e.u, e.H);
    }
  },
  polaroids: (e) => {
    const s = snap(e);
    const soft = blurred(e, 16, 3);
    const c = e.ctx;
    c.drawImage(soft, 0, 0, e.W, e.H);
    wash(e, "source-over", "rgba(10,6,24,0.45)");
    const w = e.W * 0.56, h = w * 1.18, m = w * 0.05;
    const side = Math.min(e.W, e.H * 0.8);
    ([[0.33, 0.27, -0.14, 0.18], [0.67, 0.5, 0.1, 0.5], [0.36, 0.74, -0.06, 0.82]] as const).forEach(([x, y, r, crop], i) => {
      c.save();
      c.translate(x * e.W, y * e.H); c.rotate(r + Math.sin(e.t * 1.1 + i * 2) * 0.02);
      c.shadowColor = "rgba(0,0,0,0.55)"; c.shadowBlur = 24 * e.u; c.shadowOffsetY = 8 * e.u;
      c.fillStyle = "#fdfcf7"; c.fillRect(-w / 2, -h / 2, w, h);
      c.shadowColor = "transparent";
      const cw = side * 0.7, cx = (e.W - cw) / 2, cy = Math.max(0, Math.min(e.H - cw, e.H * crop - cw / 2));
      c.drawImage(s, cx, cy, cw, cw, -w / 2 + m, -h / 2 + m, w - m * 2, w - m * 2);
      c.restore();
    });
  },
  "cadre-neon": (e) => {
    const hue = (e.t * 70) % 360;
    const col = `hsla(${hue},100%,65%,${0.5 + 0.5 * e.k})`;
    const m = 22 * e.u;
    border(e, m, 10 * e.u, col, 40 * e.u, col);
    border(e, m, 3 * e.u, "rgba(255,255,255,0.95)");
    const c = e.ctx;
    c.save(); c.globalCompositeOperation = "lighter";
    const per = 2 * (e.W + e.H - 4 * m);
    for (let i = 0; i < 3; i++) {
      let d = ((e.t * 0.25 + i / 3) % 1) * per;
      let x = m, y = m;
      const w = e.W - 2 * m, h = e.H - 2 * m;
      if (d < w) x += d; else if ((d -= w) < h) { x += w; y += d; } else if ((d -= h) < w) { x += w - d; y += h; } else { y += h - (d - w); }
      dot(c, x, y, 34 * e.u, "255,255,255", e.k);
    }
    c.restore();
  },
  "cadre-or": (e) => {
    const g = e.ctx.createLinearGradient(0, 0, e.W, e.H);
    const sh = (e.t * 0.25) % 1;
    g.addColorStop(0, "#8a6410"); g.addColorStop(Math.max(0.01, sh - 0.12), "#c9971c"); g.addColorStop(sh, "#fff3b0"); g.addColorStop(Math.min(0.99, sh + 0.12), "#c9971c"); g.addColorStop(1, "#8a6410");
    e.ctx.save(); e.ctx.globalAlpha = 0.4 + 0.6 * e.k;
    border(e, 15 * e.u, 30 * e.u, g);
    border(e, 40 * e.u, 3 * e.u, "#fff3b0");
    e.ctx.restore();
  },
  pellicule: (e) => {
    const c = e.ctx;
    const band = e.W * 0.085;
    c.fillStyle = "#0a0a0a";
    c.fillRect(0, 0, band, e.H); c.fillRect(e.W - band, 0, band, e.H);
    c.fillStyle = "#f2efe6";
    const step = band * 0.9, off = (e.t * 40 * e.u) % step;
    for (let y = -step + off; y < e.H; y += step) for (const x of [band * 0.27, e.W - band * 0.73]) c.fillRect(x, y, band * 0.46, step * 0.55);
  },
  "avant-apres": (e) => {
    const c = e.ctx;
    const x = e.W * (0.5 + 0.28 * Math.sin(e.t * 0.9));
    c.save();
    c.beginPath(); c.rect(0, 0, x, e.H); c.clip();
    wash(e, "saturation", "#000");
    wash(e, "source-over", "rgba(0,0,0,0.18)");
    c.restore();
    c.fillStyle = "#fff"; c.fillRect(x - 2 * e.u, 0, 4 * e.u, e.H);
    c.beginPath(); c.arc(x, e.H / 2, 22 * e.u, 0, TAU); c.fill();
    c.fillStyle = "#111"; c.font = `700 ${20 * e.u}px system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("‹ ›", x, e.H / 2);
    c.font = `700 ${24 * e.u}px system-ui, sans-serif`;
    for (const [label, lx] of [["AVANT", x / 2], ["APRÈS", (x + e.W) / 2]] as const) {
      const w = c.measureText(label).width + 24 * e.u;
      c.fillStyle = "rgba(0,0,0,0.55)"; c.fillRect(lx - w / 2, e.H * 0.06, w, 40 * e.u);
      c.fillStyle = "#fff"; c.fillText(label, lx, e.H * 0.06 + 20 * e.u);
    }
  },
  "pop-art": (e) => {
    grid(e, 2, 2);
    const c = e.ctx;
    ["#ff2d78", "#ffd400", "#00c2ff", "#8b5cf6"].forEach((col, i) => {
      c.save();
      c.beginPath(); c.rect((i % 2) * e.W / 2, Math.floor(i / 2) * e.H / 2, e.W / 2, e.H / 2); c.clip();
      wash(e, "color", col, 0.85);
      wash(e, "overlay", "rgba(128,128,128,0.4)");
      c.restore();
    });
  },
  duotone: (e) => {
    const g = e.ctx.createLinearGradient(0, 0, e.W, e.H);
    g.addColorStop(0, "#7c3aed"); g.addColorStop(1, "#1d9bf0");
    wash(e, "color", g, e.k);
    wash(e, "overlay", "rgba(70,40,160,0.35)", e.k);
  },
  rgb: (e) => {
    const s = snap(e, 0);
    const r = scratch(2, e.W, e.H);
    r.drawImage(s, 0, 0); r.globalCompositeOperation = "multiply"; r.fillStyle = "#ff0000"; r.fillRect(0, 0, e.W, e.H);
    const gb = scratch(1, e.W, e.H);
    gb.drawImage(s, 0, 0); gb.globalCompositeOperation = "multiply"; gb.fillStyle = "#00ffff"; gb.fillRect(0, 0, e.W, e.H);
    const off = (6 + 14 * e.k) * e.u * (0.6 + 0.4 * Math.sin(e.t * 3));
    const c = e.ctx;
    c.drawImage(gb.canvas, -off, 0);
    c.save(); c.globalCompositeOperation = "lighter"; c.drawImage(r.canvas, off, 0); c.restore();
  },
  mosaique: (e) => {
    const cell = (8 + 26 * e.k) * e.u;
    const s = scratch(2, e.W / cell, e.H / cell);
    s.drawImage(e.ctx.canvas, 0, 0, s.canvas.width, s.canvas.height);
    const c = e.ctx;
    c.save(); c.imageSmoothingEnabled = false; c.drawImage(s.canvas, 0, 0, e.W, e.H); c.restore();
  },
  "flash-photo": (e) => {
    const p = (e.t * 0.7) % 1;
    const m = 34 * e.u;
    const c = e.ctx;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, e.W, m); c.fillRect(0, 0, m, e.H); c.fillRect(e.W - m, 0, m, e.H); c.fillRect(0, e.H - m * 3, e.W, m * 3);
    c.strokeStyle = "rgba(255,255,255,0.9)"; c.lineWidth = 3 * e.u;
    const L = 46 * e.u, a = m * 2.2;
    for (const [x, y, sx, sy] of [[a, a, 1, 1], [e.W - a, a, -1, 1], [a, e.H - m * 4.2, 1, -1], [e.W - a, e.H - m * 4.2, -1, -1]] as const) {
      c.beginPath(); c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L); c.stroke();
    }
    if (p < 0.14) wash(e, "source-over", `rgba(255,255,255,${(1 - p / 0.14) * 0.9 * e.k})`);
  },
};

export const FX_RENDER_IDS: readonly string[] = Object.keys(FX);

/** Dessine l'effet `id` par-dessus le contenu actuel du canvas. Renvoie false si le suivi nécessaire manque (rien n'est dessiné). */
export function drawFx(ctx: C, id: string, t: number, W: number, H: number, amount: number, track: FxTrack | null, needs: "aucun" | "corps" | "visage"): boolean {
  const fn = FX[id];
  if (!fn) return drawProFx(ctx, id, t, W, H, amount);
  if (amount <= 0) return true;
  if (needs === "corps" && !track?.body) return false;
  if (needs === "visage" && !track?.face) return false;
  const e: Env = { ctx, t, W, H, k: Math.min(1, Math.max(0.2, amount)), u: Math.min(W, H) / 720 };
  if (track?.body) e.body = track.body;
  if (track?.face) e.face = track.face;
  ctx.save();
  try {
    fn(e);
  } finally {
    ctx.restore();
  }
  return true;
}
