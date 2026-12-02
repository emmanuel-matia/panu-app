// Browser-only, on-device person segmentation (MediaPipe). Frames never leave the device.
import type { ImageSegmenter } from "@mediapipe/tasks-vision";
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
let pending: Promise<ImageSegmenter> | null = null;
export function loadSegmenter(): Promise<ImageSegmenter> {
  pending ??= (async () => {
    const { ImageSegmenter, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(WASM);
    return ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: "GPU" }, runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false });
  })();
  pending.catch(() => { pending = null; });
  return pending;
}
/** Writes the person mask (alpha = confidence) into `out`; returns false when no mask was produced. */
export function segmentInto(seg: ImageSegmenter, video: HTMLVideoElement, out: HTMLCanvasElement, ts: number) {
  let ok = false;
  seg.segmentForVideo(video, ts, (r) => {
    const m = r.confidenceMasks?.[0]; if (!m) return;
    const w = m.width, h = m.height, data = m.getAsFloat32Array();
    if (out.width !== w || out.height !== h) { out.width = w; out.height = h; }
    const g = out.getContext("2d"); if (!g) return;
    const img = g.createImageData(w, h);
    for (let i = 0; i < data.length; i++) { const a = data[i]!; img.data[i * 4 + 3] = a < 0.35 ? 0 : a > 0.65 ? 255 : Math.round((a - 0.35) / 0.3 * 255); }
    g.putImageData(img, 0, 0); ok = true;
  });
  return ok;
}
