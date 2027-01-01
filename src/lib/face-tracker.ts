// Browser-only, on-device face landmarks (MediaPipe). No image or face data leaves the device or is stored.
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
let pending: Promise<FaceLandmarker> | null = null;
export function loadFaceTracker(): Promise<FaceLandmarker> {
  pending ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(WASM);
    const make = (delegate: "GPU" | "CPU") => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numFaces: 1 });
    // Certains téléphones refusent le calcul sur la puce graphique : le processeur prend alors le relais.
    return make("GPU").catch(() => make("CPU"));
  })();
  pending.catch(() => { pending = null; });
  return pending;
}
