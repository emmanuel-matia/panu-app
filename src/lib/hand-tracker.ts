// Navigateur uniquement : repères des mains calculés sur l'appareil (MediaPipe). Aucune image ne quitte le téléphone et rien n'est enregistré.
import type { HandLandmarker } from "@mediapipe/tasks-vision";
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let pending: Promise<HandLandmarker> | null = null;
export function loadHandTracker(): Promise<HandLandmarker> {
  pending ??= (async () => {
    const { HandLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(WASM);
    return HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: "GPU" }, runningMode: "VIDEO", numHands: 2 });
  })();
  pending.catch(() => { pending = null; });
  return pending;
}
