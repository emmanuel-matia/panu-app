/** Projet de démonstration de PANU Effect Studio : médias dessinés et son synthétisé ici même (créations
 * originales de PANU, aucun fichier externe), assemblés en un vrai projet modifiable. Navigateur uniquement. */
import { DEFAULT_CHROMA } from "./effect-engine";
import { emptyProject, newClip, type MediaLayer, type Project } from "./editor-rules";

function toFile(canvas: HTMLCanvasElement, name: string, type: "image/jpeg" | "image/png"): Promise<File> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(new File([b], name, { type })) : reject(new Error("Image de démonstration impossible à créer."))), type, 0.9));
}

function scene(n: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 720;
  c.height = 1280;
  const x = c.getContext("2d")!;
  const palettes = [["#1b1464", "#7b2ff7", "#f107a3"], ["#03254c", "#1167b1", "#2ad4c9"], ["#3a0d2e", "#c2185b", "#ffb300"], ["#0b3d2e", "#2e9e5b", "#f4e04d"]];
  const [a, b, d] = palettes[n % palettes.length]!;
  const g = x.createLinearGradient(0, 0, 720, 1280);
  g.addColorStop(0, a!);
  g.addColorStop(0.6, b!);
  g.addColorStop(1, d!);
  x.fillStyle = g;
  x.fillRect(0, 0, 720, 1280);
  for (let i = 0; i < 14; i++) {
    x.globalAlpha = 0.12 + (i % 4) * 0.05;
    x.fillStyle = i % 2 ? "#ffffff" : d!;
    x.beginPath();
    x.arc((i * 197 + n * 90) % 720, (i * 331 + n * 140) % 1280, 40 + ((i * 53) % 120), 0, Math.PI * 2);
    x.fill();
  }
  x.globalAlpha = 1;
  x.fillStyle = "rgba(255,255,255,0.92)";
  x.font = "bold 300px system-ui, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(String(n + 1), 360, 600);
  x.font = "bold 44px system-ui, sans-serif";
  x.fillText("Votre photo ici", 360, 820);
  return c;
}

function greenStar(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 600;
  c.height = 600;
  const x = c.getContext("2d")!;
  x.fillStyle = "#00d000";
  x.fillRect(0, 0, 600, 600);
  const g = x.createRadialGradient(300, 280, 20, 300, 300, 260);
  g.addColorStop(0, "#fff6c2");
  g.addColorStop(1, "#f5a300");
  x.fillStyle = g;
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 250 : 110;
    const a = -Math.PI / 2 + (i / 10) * 2 * Math.PI;
    x[i ? "lineTo" : "moveTo"](300 + r * Math.cos(a), 300 + r * Math.sin(a));
  }
  x.closePath();
  x.fill();
  x.fillStyle = "#3b1d00";
  x.font = "bold 76px system-ui, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("PANU", 300, 315);
  return c;
}

/** Courte mélodie synthétisée (gamme pentatonique), enregistrée en WAV mono 16 bits. */
export function demoMelody(seconds = 12, rate = 22050): File {
  const total = Math.floor(seconds * rate);
  const pcm = new Int16Array(total);
  const scale = [261.63, 293.66, 329.63, 392, 440, 523.25];
  const pattern = [0, 2, 4, 2, 3, 5, 4, 2, 1, 3, 4, 3, 0, 2, 5, 4];
  const beat = 0.375;
  for (let i = 0; i < total; i++) {
    const t = i / rate;
    const step = Math.floor(t / beat);
    const local = t - step * beat;
    const f = scale[pattern[step % pattern.length]!]!;
    const env = Math.exp(-local * 5) * Math.min(1, local * 60);
    const bass = Math.sin(2 * Math.PI * (f / 4) * t) * 0.25 * (step % 4 === 0 ? Math.exp(-local * 3) : 0);
    const kick = step % 2 === 0 ? Math.sin(2 * Math.PI * 70 * local * Math.exp(-local * 9)) * Math.exp(-local * 14) * 0.5 : 0;
    const v = (Math.sin(2 * Math.PI * f * t) * 0.5 + Math.sin(2 * Math.PI * f * 2 * t) * 0.15) * env + bass + kick;
    pcm[i] = Math.max(-1, Math.min(1, v * 0.7)) * 32767;
  }
  const head = new DataView(new ArrayBuffer(44));
  const text = (o: number, s: string) => { for (let i = 0; i < s.length; i++) head.setUint8(o + i, s.charCodeAt(i)); };
  text(0, "RIFF");
  head.setUint32(4, 36 + pcm.byteLength, true);
  text(8, "WAVEfmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, rate, true);
  head.setUint32(28, rate * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  text(36, "data");
  head.setUint32(40, pcm.byteLength, true);
  return new File([head.buffer, pcm.buffer], "melodie-panu.wav", { type: "audio/wav" });
}

/** Construit le projet de démonstration ; `register` range chaque fichier dans le projet et renvoie son adresse locale. */
export async function buildDemoProject(register: (file: File) => string, id: () => string): Promise<Project> {
  const photos = await Promise.all([0, 1, 2].map((n) => toFile(scene(n), `photo-${n + 1}.jpg`, "image/jpeg")));
  const inset = await toFile(scene(3), "photo-4.jpg", "image/jpeg");
  const star = await toFile(greenStar(), "etoile-fond-vert.png", "image/png");
  const music = demoMelody();
  const urls = photos.map(register);
  const clips = urls.map((src, i) => ({
    ...newClip(id(), src, `Photo ${i + 1}`, 0, "photo"), end: 4, zoomFrom: 1, zoomTo: 1.18, panFrom: i % 2 ? 0.3 : -0.3, panTo: 0,
    ...(i === 1 ? { transition: "balayage" as const, transitionSeconds: 0.8 } : i === 2 ? { transition: "masque" as const, transitionSeconds: 0.9 } : {}),
  }));
  const layer = (src: string, name: string, aspect: number, rest: Partial<MediaLayer>): MediaLayer => ({
    id: id(), kind: "photo", src, name, start: 0, end: 12, x: 0.5, y: 0.5, width: 0.4, aspect, rotation: 0, opacity: 1, inPoint: 0, duration: 0, volume: 1, ...rest,
  });
  const p = emptyProject("9:16", "remplir");
  return {
    ...p,
    clips,
    layers: [
      layer(register(inset), "Photo 4", 720 / 1280, {
        start: 1.5, end: 10.5, x: 0.72, y: 0.22, width: 0.42, mask: "cercle", cover: true, aspect: 1, animIn: "zoom", animOut: "fondu",
        keys: [
          { at: 0, x: 0.72, y: 0.22, scale: 1, rot: 0, opacity: 1, ease: "lineaire" },
          { at: 4.5, x: 0.28, y: 0.3, scale: 1.25, rot: 0, opacity: 1, ease: "douce" },
          { at: 9, x: 0.7, y: 0.8, scale: 0.9, rot: 0, opacity: 1, ease: "rebond" },
        ],
      }),
      layer(register(star), "Étoile sur fond vert", 1, {
        start: 0.3, end: 11.7, x: 0.2, y: 0.75, width: 0.45, chroma: { ...DEFAULT_CHROMA }, keep: true,
        keys: [
          { at: 0, x: 0.2, y: 0.78, scale: 0.4, rot: -40, opacity: 0, ease: "lineaire" },
          { at: 1.2, x: 0.3, y: 0.7, scale: 1, rot: 0, opacity: 1, ease: "elastique" },
          { at: 5.5, x: 0.75, y: 0.55, scale: 0.8, rot: 180, opacity: 1, ease: "douce" },
          { at: 9.5, x: 0.5, y: 0.45, scale: 1.5, rot: 360, opacity: 1, ease: "sortie" },
          { at: 11.4, x: 0.5, y: 0.45, scale: 2.4, rot: 360, opacity: 0, ease: "entree" },
        ],
      }),
    ],
    overlays: [{
      id: id(), kind: "texte", content: "PANU Effect Studio", start: 0.5, end: 11.5, x: 0.5, y: 0.9, size: 60, color: "#ffffff", animated: true, font: "impact",
      keys: [
        { at: 0, x: 0.5, y: 0.93, scale: 0.7, rot: 0, opacity: 1, ease: "lineaire" },
        { at: 3, x: 0.5, y: 0.1, scale: 1, rot: 0, opacity: 1, ease: "douce" },
        { at: 8, x: 0.5, y: 0.5, scale: 1.3, rot: -6, opacity: 1, ease: "rebond" },
      ],
    }],
    tracks: [{ id: id(), kind: "musique", src: register(music), name: "Mélodie PANU (démonstration)", at: 0, volume: 0.8, effect: "reverb", duration: 12, length: 12, fadeIn: 1, fadeOut: 2 }],
  };
}
