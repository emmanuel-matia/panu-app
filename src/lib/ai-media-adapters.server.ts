/** Adaptateurs média Gemini et OpenAI ajoutés au moteur multifournisseurs (serveur uniquement). */
import { base64ToBytes, providerError } from "./ai-providers.server";

type Bytes = { bytes: ArrayBuffer; mime: string };

const GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
const OPENAI_TTS_MODEL = "gpt-4o-mini-tts";
const OPENAI_IMAGE_MODEL = "gpt-image-1";

/** Voix PANU (identifiants historiques) → voix équivalentes chez Gemini et OpenAI. */
const VOICE_MAP: Record<string, { gemini: string; openai: string }> = {
  EXAVITQu4vr4xnSDxMaL: { gemini: "Aoede", openai: "coral" },
  FGY2WhTYpPnrIDTdsKH5: { gemini: "Kore", openai: "nova" },
  JBFqnCBsd6RMkjVDRZzb: { gemini: "Charon", openai: "onyx" },
  onwK4e9ZLuTAKqWW03F9: { gemini: "Orus", openai: "ash" },
};
const voiceFor = (voiceId: string) => VOICE_MAP[voiceId] ?? { gemini: "Kore", openai: "coral" };

/** Enveloppe WAV autour d'un son brut PCM 16 bits mono (format renvoyé par certains modèles Gemini). */
export function pcmToWav(pcm: ArrayBuffer, sampleRate: number): ArrayBuffer {
  const out = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(out);
  const text = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  new Uint8Array(out, 44).set(new Uint8Array(pcm));
  return out;
}

export async function geminiVoice(key: string, text: string, voiceId: string): Promise<Bytes> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS_MODEL}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceFor(voiceId).gemini } } },
      },
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw await providerError("Gemini", response);
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
  };
  const audio = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!audio?.data) throw new Error("Gemini n'a renvoyé aucun son.");
  const mime = audio.mimeType ?? "audio/wav";
  const bytes = base64ToBytes(audio.data);
  if (/L16|pcm/i.test(mime)) {
    const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
    return { bytes: pcmToWav(bytes, rate), mime: "audio/wav" };
  }
  return { bytes, mime: mime.split(";")[0] || "audio/wav" };
}

export async function openaiVoice(key: string, text: string, voiceId: string): Promise<Bytes> {
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: OPENAI_TTS_MODEL, voice: voiceFor(voiceId).openai, input: text, response_format: "mp3" }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw await providerError("OpenAI", response);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0) throw new Error("OpenAI n'a renvoyé aucun son.");
  return { bytes, mime: "audio/mpeg" };
}

const OPENAI_SIZE = { portrait: "1024x1536", square: "1024x1024", landscape: "1536x1024" } as const;

export async function openaiImage(key: string, prompt: string, format: keyof typeof OPENAI_SIZE): Promise<Bytes> {
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: OPENAI_IMAGE_MODEL, prompt, size: OPENAI_SIZE[format], quality: "low", n: 1 }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw await providerError("OpenAI", response);
  const body = (await response.json()) as { data?: { b64_json?: string }[] };
  const b64 = body.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI n'a renvoyé aucune image.");
  return { bytes: base64ToBytes(b64), mime: "image/png" };
}
