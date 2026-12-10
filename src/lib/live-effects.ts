/** Effets du Studio Live, appliqués image par image sur un canvas diffusé (pas un simple habillage). */
export type EffectCategory = 'effets' | 'filtres' | 'beaute' | 'fond';
/** Réglages d'intensité (0–100) appliqués en direct à l'image diffusée. */
export type LookForce = { optimiser: number; beaute: number; maquillage: number; filtre: number };
export type LiveLook = { effet: string; filtre: string; beaute: string; fond: string; optimiser: boolean; maquillage: string; force: LookForce };
export const DEFAULT_FORCE: LookForce = { optimiser: 60, beaute: 60, maquillage: 60, filtre: 100 };
export const DEFAULT_LOOK: LiveLook = { effet: 'aucun', filtre: 'normal', beaute: 'aucun', fond: 'aucun', optimiser: false, maquillage: 'aucun', force: DEFAULT_FORCE };
export const EFFECT_OPTIONS: Record<EffectCategory, { id: string; label: string }[]> = {
  effets: [{ id: 'aucun', label: 'Aucun' }, { id: 'flou', label: 'Flou' }, { id: 'cinema', label: 'Cinéma' }, { id: 'coeurs', label: 'Cœurs' }, { id: 'etoiles', label: 'Étoiles' }],
  filtres: [{ id: 'normal', label: 'Normal' }, { id: 'chaud', label: 'Chaud' }, { id: 'froid', label: 'Froid' }, { id: 'vif', label: 'Vif' }, { id: 'nb', label: 'N&B' }, { id: 'sepia', label: 'Sépia' }],
  beaute: [{ id: 'aucun', label: 'Aucun' }, { id: 'doux', label: 'Lisser' }, { id: 'eclat', label: 'Éclat' }, { id: 'relief', label: 'Relief' }],
  fond: [{ id: 'aucun', label: 'Aucun' }, { id: 'flou-fond', label: 'Flou fond' }, { id: 'photo', label: 'Ma photo' }, { id: 'panu-nuit', label: 'Nuit PANU' }, { id: 'panu-violet', label: 'Violet' }, { id: 'panu-aurore', label: 'Aurore' }, { id: 'vignette', label: 'Vignette' }, { id: 'halo', label: 'Halo PANU' }],
};
export const CATEGORY_LABELS: Record<EffectCategory, string> = { effets: 'Effets', filtres: 'Filtres', beaute: 'Beauté', fond: 'Arrière-plan' };
/** Maquillage : couleur des lèvres et des joues, posée sur le visage suivi par l'appareil. */
export const MAKEUP_OPTIONS: { id: string; label: string; lips: string; cheeks: string }[] = [
  { id: 'aucun', label: 'Aucun', lips: '', cheeks: '' },
  { id: 'rouge', label: 'Rouge', lips: '#c1121f', cheeks: '#e5677a' },
  { id: 'rose', label: 'Rosé', lips: '#e75480', cheeks: '#f08fa9' },
  { id: 'nude', label: 'Nude', lips: '#a8553f', cheeks: '#c97f63' },
  { id: 'prune', label: 'Prune', lips: '#6d1f5e', cheeks: '#a3537f' },
];
export function needsFace(l: LiveLook) { return l.maquillage !== 'aucun' && l.force.maquillage > 0; }
export function clampForce(v: number) { return Math.max(0, Math.min(100, Math.round(Number.isFinite(v) ? v : 0))); }

const n = (v: number) => String(+v.toFixed(3));
/** Filtre CSS canvas combiné (optimisation + effet + filtre + beauté), dosé par les curseurs d'intensité. */
export function canvasFilter(l: LiveLook): string {
  const parts: string[] = [];
  const o = clampForce(l.force.optimiser) / 100, f = clampForce(l.force.filtre) / 100, b = clampForce(l.force.beaute) / 100;
  if (l.optimiser && o > 0) parts.push(`brightness(${n(1 + 0.08 * o)}) contrast(${n(1 + 0.1 * o)}) saturate(${n(1 + 0.18 * o)})`);
  if (l.effet === 'flou') parts.push('blur(6px)');
  if (l.effet === 'cinema') parts.push('contrast(1.15) saturate(0.85)');
  if (f > 0) {
    if (l.filtre === 'chaud') parts.push(`sepia(${n(0.25 * f)}) saturate(${n(1 + 0.3 * f)}) hue-rotate(${n(-10 * f)}deg)`);
    if (l.filtre === 'froid') parts.push(`saturate(${n(1 + 0.1 * f)}) hue-rotate(${n(15 * f)}deg) brightness(${n(1 + 0.03 * f)})`);
    if (l.filtre === 'vif') parts.push(`saturate(${n(1 + 0.6 * f)}) contrast(${n(1 + 0.1 * f)})`);
    if (l.filtre === 'nb') parts.push(`grayscale(${n(f)})`);
    if (l.filtre === 'sepia') parts.push(`sepia(${n(0.8 * f)})`);
  }
  if (b > 0) {
    if (l.beaute === 'doux') parts.push(`blur(${n(1.4 * b)}px) brightness(${n(1 + 0.1 * b)})`);
    if (l.beaute === 'eclat') parts.push(`brightness(${n(1 + 0.2 * b)}) saturate(${n(1 + 0.25 * b)}) contrast(${n(1 - 0.08 * b)})`);
    if (l.beaute === 'relief') parts.push(`contrast(${n(1 + 0.25 * b)}) saturate(${n(1 + 0.05 * b)})`);
  }
  return parts.length ? parts.join(' ') : 'none';
}

/** Contours des lèvres et repères des joues du maillage MediaPipe (478 points). */
const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const LIPS_INNER = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
export type FacePoint = { x: number; y: number };
/** Pose le maquillage sur le visage détecté ; sans visage, l'image reste intacte. */
export function drawMakeup(g: CanvasRenderingContext2D, face: FacePoint[], look: LiveLook, crop: { x: number; y: number; w: number; h: number }) {
  const tone = MAKEUP_OPTIONS.find(o => o.id === look.maquillage); const t = clampForce(look.force.maquillage) / 100;
  if (!tone?.lips || t <= 0 || face.length < 400) return;
  const at = (i: number) => { const p = face[i]; return p ? { x: crop.x + p.x * crop.w, y: crop.y + p.y * crop.h } : null; };
  const ring = (ids: number[]) => { let first = true; for (const i of ids) { const p = at(i); if (!p) continue; if (first) { g.moveTo(p.x, p.y); first = false; } else g.lineTo(p.x, p.y); } g.closePath(); };
  g.save();
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.75 * t; g.fillStyle = tone.lips; g.filter = 'blur(1.5px)';
  g.beginPath(); ring(LIPS_OUTER); ring(LIPS_INNER); g.fill('evenodd');
  g.filter = 'none'; g.globalCompositeOperation = 'soft-light';
  const left = at(234), right = at(454);
  const width = left && right ? Math.hypot(right.x - left.x, right.y - left.y) : 0;
  for (const i of [205, 425]) {
    const p = at(i); if (!p || !width) continue;
    const r = width * 0.16; const blush = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    blush.addColorStop(0, tone.cheeks); blush.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.6 * t; g.fillStyle = blush; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** Virtual backgrounds replace what is behind the person; they need on-device segmentation. */
export const VIRTUAL_BACKGROUNDS = ['flou-fond', 'photo', 'panu-nuit', 'panu-violet', 'panu-aurore'] as const;
export function needsSegmentation(l: LiveLook) { return (VIRTUAL_BACKGROUNDS as readonly string[]).includes(l.fond); }
export const PANU_BACKDROPS: Record<string, [string, string, string]> = { 'panu-nuit': ['#0b1030', '#1e1b4b', '#3b0764'], 'panu-violet': ['#4c1d95', '#7c3aed', '#db2777'], 'panu-aurore': ['#1d4ed8', '#7c3aed', '#ec4899'] };

/** Recadrage « cover » d'une source vers le format de sortie. */
export function coverCrop(sw: number, sh: number, W: number, H: number) {
  const scale = Math.max(W / sw, H / sh); const w = sw * scale, h = sh * scale;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

type Particle = { x: number; y: number; v: number; s: number; a: number };
export type Backdrop = { mask: HTMLCanvasElement | null; image: HTMLImageElement | null; face?: FacePoint[] | null };
export function createRenderer(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!; let parts: Particle[] = [];
  const person = document.createElement('canvas'); const pg = person.getContext('2d')!;
  return (video: HTMLVideoElement, look: LiveLook, backdrop?: Backdrop) => {
    const W = canvas.width, H = canvas.height;
    if (!video.videoWidth) return;
    const c = coverCrop(video.videoWidth, video.videoHeight, W, H);
    if (backdrop?.mask && needsSegmentation(look) && (look.fond !== 'photo' || backdrop.image)) {
      // Background first, then only the person's pixels (mask) from the real camera on top.
      if (look.fond === 'flou-fond') { g.filter = 'blur(14px)'; g.drawImage(video, c.x, c.y, c.w, c.h); g.filter = 'none'; }
      else if (look.fond === 'photo' && backdrop.image) { const b = coverCrop(backdrop.image.naturalWidth, backdrop.image.naturalHeight, W, H); g.drawImage(backdrop.image, b.x, b.y, b.w, b.h); }
      else { const [a, m, z] = PANU_BACKDROPS[look.fond] ?? PANU_BACKDROPS['panu-nuit']!; const lg = g.createLinearGradient(0, 0, W, H); lg.addColorStop(0, a); lg.addColorStop(0.55, m); lg.addColorStop(1, z); g.fillStyle = lg; g.fillRect(0, 0, W, H); }
      if (person.width !== W || person.height !== H) { person.width = W; person.height = H; }
      pg.globalCompositeOperation = 'source-over'; pg.clearRect(0, 0, W, H);
      pg.drawImage(backdrop.mask, c.x, c.y, c.w, c.h);
      pg.globalCompositeOperation = 'source-in'; pg.filter = canvasFilter(look); pg.drawImage(video, c.x, c.y, c.w, c.h); pg.filter = 'none';
      g.drawImage(person, 0, 0);
    } else {
      g.filter = canvasFilter(look);
      g.drawImage(video, c.x, c.y, c.w, c.h); g.filter = 'none';
    }
    if (backdrop?.face && needsFace(look)) drawMakeup(g, backdrop.face, look, c);
    if (look.effet === 'cinema') { g.fillStyle = '#000'; g.fillRect(0, 0, W, H * 0.09); g.fillRect(0, H * 0.91, W, H * 0.09); }
    if (look.fond === 'vignette' || look.fond === 'halo') {
      const r = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
      r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, look.fond === 'halo' ? 'rgba(124,58,237,0.55)' : 'rgba(0,0,0,0.65)');
      g.fillStyle = r; g.fillRect(0, 0, W, H);
    }
    if (look.effet === 'coeurs' || look.effet === 'etoiles') {
      if (parts.length < 28 && Math.random() < 0.3) parts.push({ x: Math.random() * W, y: H + 20, v: 1.5 + Math.random() * 2.5, s: 18 + Math.random() * 26, a: 1 });
      g.font = '32px sans-serif';
      parts = parts.filter(p => (p.y -= p.v * 2, p.a = Math.min(1, p.y / (H * 0.6)), p.y > -40));
      for (const p of parts) { g.globalAlpha = Math.max(0, p.a); g.font = `${p.s}px sans-serif`; g.fillText(look.effet === 'coeurs' ? '💖' : '✨', p.x, p.y); }
      g.globalAlpha = 1;
    } else parts = [];
  };
}
