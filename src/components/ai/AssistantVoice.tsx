import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { generateAiVoice } from "@/lib/ai-media.functions";
import { DICTATION_MAX_SECONDS, speakableText } from "@/lib/assistant-rules";
import { transcribeDictation } from "@/lib/assistant.functions";
import { AI_CREDIT_COSTS, creditsLabel } from "@/lib/credits";
import { recordingToWavBase64 } from "@/lib/dictation";
import { AI_MEDIA_PROMPT_MIN, AI_VOICE_TEXT_MAX, AI_VOICES } from "@/lib/media-rules";

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Micro de l'Assistant IA : enregistre une question (une minute au plus), la fait transcrire et la place dans le champ. */
export function DictationButton({ className, disabled, onText, onError }: { className: string; disabled: boolean; onText: (text: string) => void; onError: (message: string | null) => void }) {
  const transcribe = useServerFn(transcribeDictation);
  const queryClient = useQueryClient();
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const [recording, setRecording] = useState(false);

  const work = useMutation({
    mutationFn: async (blob: Blob) => transcribe({ data: { audio: await recordingToWavBase64(blob) } }),
    onSuccess: (r) => {
      if (r.text.trim()) onText(r.text.trim());
      else onError("Aucune parole n'a été comprise. Réessayez plus près du micro.");
    },
    onError: (e) => onError(message(e, "La dictée n'a pas fonctionné. Réessayez.")),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["credits"] }),
  });

  useEffect(
    () => () => {
      if (recorder.current) recorder.current.onstop = null;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(() => {
    if (!recording) return;
    const timer = setTimeout(() => recorder.current?.stop(), DICTATION_MAX_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [recording]);

  async function begin() {
    onError(null);
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("Le micro n'est pas disponible sur ce navigateur.");
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = s;
      const mime = ["audio/webm", "audio/ogg", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(s, mime ? { mimeType: mime } : {});
      recorder.current = r;
      const chunks: BlobPart[] = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        s.getTracks().forEach((t) => t.stop());
        setRecording(false);
        work.mutate(new Blob(chunks, { type: r.mimeType }));
      };
      r.start();
      setRecording(true);
    } catch (e) {
      onError(e instanceof DOMException ? "Autorisez le micro pour dicter votre question." : message(e, "Le micro n'a pas pu démarrer."));
    }
  }

  const cost = creditsLabel(AI_CREDIT_COSTS.text);
  return (
    <button
      type="button"
      className={`${className} ${recording ? "border-destructive text-destructive" : ""}`}
      aria-label={recording ? "Arrêter et transcrire" : `Dicter ma question (${cost})`}
      title={recording ? "Arrêter et transcrire" : `Dicter ma question · ${cost}`}
      aria-pressed={recording}
      disabled={disabled || work.isPending}
      onClick={() => (recording ? recorder.current?.stop() : void begin())}
    >
      {work.isPending ? <Loader2 className="size-5 animate-spin" /> : recording ? <Square className="size-5 animate-pulse" /> : <Mic className="size-5" />}
    </button>
  );
}

/** Lecture à voix haute d'une réponse de l'assistant (voix off existante ; rien n'est lancé sans appui). */
export function ListenButton({ reply, onError }: { reply: string; onError: (message: string | null) => void }) {
  const speak = useServerFn(generateAiVoice);
  const queryClient = useQueryClient();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const text = speakableText(reply, AI_VOICE_TEXT_MAX);

  const play = (url: string) => {
    const player = audio.current ?? new Audio();
    audio.current = player;
    if (player.src !== url) player.src = url;
    player.onended = () => setPlaying(false);
    player.onpause = () => setPlaying(false);
    player.onplay = () => setPlaying(true);
    void player.play().catch(() => onError("La lecture n'a pas pu démarrer. Réessayez."));
  };
  const voice = useMutation({
    mutationFn: () => speak({ data: { text, voiceId: AI_VOICES[0].id } }),
    onMutate: () => onError(null),
    onSuccess: (r) => play(r.url),
    onError: (e) => onError(message(e, "La lecture à voix haute n'a pas fonctionné. Réessayez.")),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["credits"] }),
  });
  useEffect(() => () => audio.current?.pause(), []);

  if (text.length < AI_MEDIA_PROMPT_MIN) return null;
  return (
    <button
      type="button"
      className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground hover:bg-muted disabled:opacity-50"
      disabled={voice.isPending}
      onClick={() => {
        if (playing) audio.current?.pause();
        else if (voice.data) play(voice.data.url);
        else voice.mutate();
      }}
    >
      {voice.isPending ? <Loader2 className="size-3.5 animate-spin" /> : playing ? <Square className="size-3.5" /> : <Volume2 className="size-3.5" />}
      {voice.isPending ? "Préparation…" : playing ? "Arrêter" : voice.data ? "Réécouter" : `Écouter · ${creditsLabel(AI_CREDIT_COSTS.voice)}`}
    </button>
  );
}
