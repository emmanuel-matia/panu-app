/** Suivi du corps et du visage pour les effets (navigateur uniquement, MediaPipe sur l'appareil).
 * Aucune image ne quitte le téléphone et rien n'est enregistré : seuls des repères temporaires sont calculés. */
import type { FaceLandmarker, HandLandmarker, ImageSegmenter, NormalizedLandmark } from "@mediapipe/tasks-vision";

import { loadFaceTracker } from "./face-tracker";
import { faceFromLandmarks, bodyMarks, liveInterval, liveProbeSize } from "./fx-track-rules";
import type { FxBody, FxFace, FxTrack } from "./fx-render";
import { loadHandTracker } from "./hand-tracker";
import { loadSegmenter } from "./live-segmenter";

export type FxTrackState = "inactif" | "chargement" | "pret" | "erreur";

class FxTracker {
  private seg: ImageSegmenter | null = null;
  private face: FaceLandmarker | null = null;
  private hand: HandLandmarker | null = null;
  private mask: HTMLCanvasElement | null = null;
  private person: HTMLCanvasElement | null = null;
  private stamp = 0;
  private lastBody: Omit<FxBody, "person" | "mask"> | null = null;

  /** Charge les modèles nécessaires (une seule fois) ; false si l'appareil ou la connexion ne le permet pas. */
  async ensure(needs: { corps: boolean; visage: boolean }): Promise<boolean> {
    try {
      if (needs.corps && !this.seg) this.seg = await loadSegmenter();
      if (needs.visage && !this.face) this.face = await loadFaceTracker();
      return true;
    } catch {
      return false;
    }
  }
  ready(needs: { corps: boolean; visage: boolean }): boolean {
    return (!needs.corps || Boolean(this.seg)) && (!needs.visage || Boolean(this.face));
  }

  /** Charge le suivi des mains (une seule fois) ; false si l'appareil ou la connexion ne le permet pas. */
  async ensureHands(): Promise<boolean> {
    try {
      this.hand ??= await loadHandTracker();
      return true;
    } catch {
      return false;
    }
  }
  handsReady(): boolean {
    return Boolean(this.hand);
  }
  /** Repères (21 points, fractions de l'image) de chaque main visible sur `canvas`. */
  private handsLast: { at: number; cost: number; out: { x: number; y: number }[][] } | null = null;
  /** `fresh` faux (lecture, export) : sur un appareil lent, la détection n'est refaite qu'une image sur plusieurs
   * et la dernière position connue sert entre-temps, pour que la vidéo reste fluide. */
  hands(canvas: HTMLCanvasElement, fresh = true): { x: number; y: number }[][] {
    if (!this.hand) return [];
    const began = performance.now();
    const last = this.handsLast;
    if (!fresh && last && began - last.at < Math.min(400, last.cost * 2)) return last.out;
    const ts = (this.stamp = Math.max(this.stamp + 1, began));
    try {
      const out = this.hand.detectForVideo(canvas, ts).landmarks.map((lm) => lm.map((p) => ({ x: p.x, y: p.y })));
      const now = performance.now();
      this.handsLast = { at: now, cost: now - began, out };
      return out;
    } catch {
      return [];
    }
  }
  /** Masque de confiance (0 – 1) de la personne visible sur `source` ; null si le suivi du corps n'est pas chargé. */
  personMask(source: HTMLCanvasElement): { data: Float32Array; w: number; h: number } | null {
    if (!this.seg) return null;
    const ts = (this.stamp = Math.max(this.stamp + 1, performance.now()));
    let out: { data: Float32Array; w: number; h: number } | null = null;
    try {
      this.seg.segmentForVideo(source, ts, (r) => {
        const m = r.confidenceMasks?.[0];
        if (m) out = { data: Float32Array.from(m.getAsFloat32Array()), w: m.width, h: m.height };
      });
    } catch { /* image illisible par le modèle */ }
    return out;
  }

  private probe: HTMLCanvasElement | null = null;
  private liveSeg = { at: 0, cost: 0 };
  private liveFace: { at: number; cost: number; face: FxFace | null; raw: NormalizedLandmark[] | null } = { at: 0, cost: 0, face: null, raw: null };
  /** Oublie les derniers repères du direct (changement de caméra ou d'effet). */
  resetLive(): void {
    this.liveSeg = { at: 0, cost: 0 };
    this.liveFace = { at: 0, cost: 0, face: null, raw: null };
    this.lastBody = null;
  }
  /** Repères bruts du visage pour la caméra en direct, recalculés à la cadence que l'appareil supporte. */
  liveLandmarks(source: HTMLVideoElement | HTMLCanvasElement): NormalizedLandmark[] | null {
    if (!this.face) return null;
    const began = performance.now();
    const f = this.liveFace;
    if (f.at && began - f.at < liveInterval(f.cost)) return f.raw;
    const ts = (this.stamp = Math.max(this.stamp + 1, began));
    try { f.raw = this.face.detectForVideo(source, ts).faceLandmarks[0] ?? null; } catch { f.raw = null; }
    f.at = performance.now(); f.cost = f.at - began;
    return f.raw;
  }
  /** Suivi pour la caméra en direct : l'analyse se fait sur une image réduite et n'est refaite qu'aussi souvent que
   * l'appareil le permet ; entre deux analyses, les derniers repères servent et la découpe est refaite sur l'image du moment. */
  trackLive(ctx: CanvasRenderingContext2D, needs: { corps: boolean; visage: boolean }): FxTrack | null {
    const canvas = ctx.canvas;
    const W = canvas.width, H = canvas.height;
    const out: FxTrack = {};
    const now = performance.now();
    const segDue = needs.corps && Boolean(this.seg) && (!this.liveSeg.at || now - this.liveSeg.at >= liveInterval(this.liveSeg.cost));
    // Jamais deux analyses dans la même image : le visage attend l'image suivante quand la silhouette vient d'être refaite.
    const faceDue = needs.visage && Boolean(this.face) && !segDue && (!this.liveFace.at || now - this.liveFace.at >= liveInterval(this.liveFace.cost));
    let probe: HTMLCanvasElement | null = null;
    if (segDue || faceDue) {
      probe = this.probe ??= document.createElement("canvas");
      const size = liveProbeSize(W, H);
      if (probe.width !== size.w || probe.height !== size.h) { probe.width = size.w; probe.height = size.h; }
      probe.getContext("2d")!.drawImage(canvas, 0, 0, size.w, size.h);
    }
    if (needs.corps && this.seg) {
      this.mask ??= document.createElement("canvas");
      this.person ??= document.createElement("canvas");
      const mask = this.mask, person = this.person;
      if (segDue && probe) {
        const ts = (this.stamp = Math.max(this.stamp + 1, now));
        let marks: ReturnType<typeof bodyMarks> = null;
        try {
          this.seg.segmentForVideo(probe, ts, (r) => {
            const m = r.confidenceMasks?.[0];
            if (!m) return;
            const w = m.width, h = m.height, data = m.getAsFloat32Array();
            if (mask.width !== w || mask.height !== h) { mask.width = w; mask.height = h; }
            const g = mask.getContext("2d")!;
            const img = g.createImageData(w, h);
            for (let i = 0; i < data.length; i++) {
              const a = data[i]!;
              img.data[i * 4 + 3] = a < 0.3 ? 0 : a > 0.7 ? 255 : Math.round(((a - 0.3) / 0.4) * 255);
            }
            g.putImageData(img, 0, 0);
            marks = bodyMarks(data, w, h, W, H);
          });
        } catch { /* image illisible par le modèle */ }
        this.lastBody = marks;
        const end = performance.now();
        this.liveSeg = { at: end, cost: end - now };
      }
      if (this.lastBody) {
        if (person.width !== W || person.height !== H) { person.width = W; person.height = H; }
        const p = person.getContext("2d")!;
        p.globalCompositeOperation = "source-over";
        p.clearRect(0, 0, W, H);
        p.drawImage(canvas, 0, 0);
        p.globalCompositeOperation = "destination-in";
        p.drawImage(mask, 0, 0, W, H);
        out.body = { ...this.lastBody, person, mask };
      }
    }
    if (needs.visage && this.face) {
      if (faceDue && probe) {
        const began = performance.now();
        const ts = (this.stamp = Math.max(this.stamp + 1, began));
        let lm: NormalizedLandmark[] | undefined;
        try { lm = this.face.detectForVideo(probe, ts).faceLandmarks[0]; } catch { /* pas de visage pour cette image */ }
        const end = performance.now();
        this.liveFace = { at: end, cost: end - began, face: lm ? faceFromLandmarks(lm, W, H) : null, raw: lm ?? null };
      }
      if (this.liveFace.face) out.face = this.liveFace.face;
    }
    return out.body || out.face ? out : null;
  }

  /** Analyse l'image actuellement dessinée sur `ctx` ; le résultat reste valable jusqu'à l'appel suivant. */
  track(ctx: CanvasRenderingContext2D, needs: { corps: boolean; visage: boolean }): FxTrack | null {
    const canvas = ctx.canvas;
    const W = canvas.width, H = canvas.height;
    const out: FxTrack = {};
    const ts = (this.stamp = Math.max(this.stamp + 1, performance.now()));
    if (needs.corps && this.seg) {
      this.mask ??= document.createElement("canvas");
      this.person ??= document.createElement("canvas");
      const mask = this.mask, person = this.person;
      let marks: ReturnType<typeof bodyMarks> = null;
      try {
        this.seg.segmentForVideo(canvas, ts, (r) => {
          const m = r.confidenceMasks?.[0];
          if (!m) return;
          const w = m.width, h = m.height, data = m.getAsFloat32Array();
          if (mask.width !== w || mask.height !== h) { mask.width = w; mask.height = h; }
          const g = mask.getContext("2d")!;
          const img = g.createImageData(w, h);
          for (let i = 0; i < data.length; i++) {
            const a = data[i]!;
            img.data[i * 4 + 3] = a < 0.3 ? 0 : a > 0.7 ? 255 : Math.round(((a - 0.3) / 0.4) * 255);
          }
          g.putImageData(img, 0, 0);
          marks = bodyMarks(data, w, h, W, H);
        });
      } catch { /* image illisible par le modèle : pas de silhouette pour cette image */ }
      const found = marks ?? this.lastBody;
      if (marks) this.lastBody = marks;
      if (found) {
        if (person.width !== W || person.height !== H) { person.width = W; person.height = H; }
        const p = person.getContext("2d")!;
        p.globalCompositeOperation = "source-over";
        p.clearRect(0, 0, W, H);
        p.drawImage(canvas, 0, 0);
        p.globalCompositeOperation = "destination-in";
        p.drawImage(mask, 0, 0, W, H);
        out.body = { ...found, person, mask };
      }
    }
    if (needs.visage && this.face) {
      let lm: NormalizedLandmark[] | undefined;
      try {
        lm = this.face.detectForVideo(canvas, ts + 0.5).faceLandmarks[0];
        this.stamp = ts + 0.5;
      } catch { /* pas de visage pour cette image */ }
      const face = lm ? faceFromLandmarks(lm, W, H) : null;
      if (face) out.face = face;
    }
    return out.body || out.face ? out : null;
  }
}

/** Un seul suivi pour toute l'application : les modèles sont lourds et ne se chargent qu'une fois. */
export const fxTracker = new FxTracker();
