import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Check, Loader2, Pause, Play, X } from "lucide-react";
import { bufferToWav, decodeSound } from "@/lib/sound-library";
import { trimRange, wavePeaks } from "@/lib/sound-library-rules";
import { soundClock } from "@/lib/sound-rules";

const BARS = 96;

/** Découpage d'un son : forme d'onde réelle, début et fin de l'extrait, écoute, puis confirmation. */
export function SoundTrimmer({ file, title, onCancel, onConfirm }: { file: File; title: string; onCancel: () => void; onConfirm: (file: File, seconds: number) => void }) {
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [playing, setPlaying] = useState(false);
  const [head, setHead] = useState(0);
  const [busy, setBusy] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const node = useRef<AudioBufferSourceNode | null>(null);
  const raf = useRef(0);
  const wave = useRef<HTMLDivElement>(null);
  const drag = useRef<"start" | "end" | null>(null);

  useEffect(() => {
    let alive = true;
    setBuffer(null); setError(null);
    decodeSound(file)
      .then((b) => { if (!alive) return; setBuffer(b); setRange({ start: 0, end: b.duration }); })
      .catch(() => alive && setError("Ce son ne peut pas être lu sur cet appareil. Essayez un fichier MP3 ou M4A."));
    return () => { alive = false; };
  }, [file]);

  function stop() {
    cancelAnimationFrame(raf.current);
    if (node.current) { node.current.onended = null; try { node.current.stop(); } catch { /* déjà arrêté */ } node.current.disconnect(); node.current = null; }
    setPlaying(false);
  }
  useEffect(() => () => { stop(); void ctx.current?.close().catch(() => undefined); }, []);

  const peaks = useMemo(() => (buffer ? wavePeaks(buffer.getChannelData(0), BARS) : []), [buffer]);
  const total = buffer?.duration ?? 0;

  function play() {
    if (!buffer) return;
    if (playing) { stop(); return; }
    ctx.current ??= new AudioContext();
    const ac = ctx.current; void ac.resume();
    const src = ac.createBufferSource(); src.buffer = buffer; src.connect(ac.destination);
    const { start, end } = range; const began = ac.currentTime;
    src.onended = () => { cancelAnimationFrame(raf.current); node.current = null; setPlaying(false); setHead(start); };
    src.start(0, start, end - start); node.current = src; setPlaying(true);
    const tick = () => { setHead(Math.min(end, start + (ac.currentTime - began))); raf.current = requestAnimationFrame(tick); };
    tick();
  }

  function change(patch: Partial<{ start: number; end: number }>) {
    stop();
    const next = patch.start !== undefined
      ? trimRange(total, Math.min(patch.start, range.end - Math.min(1, total)), range.end)
      : trimRange(total, range.start, patch.end ?? range.end);
    setRange(next); setHead(next.start);
  }

  function timeAt(e: PointerEvent<HTMLDivElement>): number {
    const box = wave.current?.getBoundingClientRect();
    if (!box || !box.width) return 0;
    return Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * total;
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!buffer) return;
    const t = timeAt(e);
    drag.current = Math.abs(t - range.start) <= Math.abs(t - range.end) ? "start" : "end";
    e.currentTarget.setPointerCapture(e.pointerId);
    change({ [drag.current]: t });
  }
  function move(e: PointerEvent<HTMLDivElement>) { if (drag.current) change({ [drag.current]: timeAt(e) }); }

  function confirm() {
    if (!buffer || busy) return;
    stop(); setBusy(true);
    // Laisse l'écran afficher « Préparation » avant l'écriture du fichier.
    setTimeout(() => {
      try { const out = bufferToWav(buffer, range.start, range.end, title); onConfirm(out.file, out.seconds); }
      catch { setError("Découpage impossible sur cet appareil."); setBusy(false); }
    }, 30);
  }

  const pct = (t: number) => (total ? (t / total) * 100 : 0);
  const round = "flex size-11 shrink-0 items-center justify-center rounded-full";
  return (
    <div className="absolute inset-0 z-10 flex flex-col rounded-t-3xl bg-background p-4" role="dialog" aria-label="Découper le son">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <button type="button" aria-label="Annuler le découpage" onClick={() => { stop(); onCancel(); }} className={`${round} bg-muted`}><X className="size-5" /></button>
        <div className="min-w-0 text-center"><h3 className="truncate text-base font-bold">Découper</h3><p className="truncate text-xs text-muted-foreground">{title}</p></div>
        <button type="button" aria-label="Utiliser cet extrait" disabled={!buffer || busy} onClick={confirm} className={`${round} bg-primary text-primary-foreground disabled:opacity-50`}>{busy ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />}</button>
      </div>
      {error ? <p role="alert" className="mt-6 text-center text-sm text-destructive">{error}</p> : !buffer ? (
        <p role="status" className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Lecture du son…</p>
      ) : (
        <div className="mt-6 flex min-h-0 flex-1 flex-col gap-5">
          <div ref={wave} data-testid="forme-onde" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
            className="relative h-28 touch-none overflow-hidden rounded-2xl border border-border bg-muted/50">
            <div className="absolute inset-0 flex items-center gap-px px-1">
              {peaks.map((p, i) => {
                const t = ((i + 0.5) / BARS) * total; const on = t >= range.start && t <= range.end;
                return <span key={i} className={`min-w-0 flex-1 rounded-full ${on ? "bg-primary" : "bg-muted-foreground/40"}`} style={{ height: `${Math.max(6, p * 92)}%` }} />;
              })}
            </div>
            <span aria-hidden className="absolute inset-y-0 w-1 rounded bg-foreground" style={{ left: `calc(${pct(range.start)}% - 2px)` }} />
            <span aria-hidden className="absolute inset-y-0 w-1 rounded bg-foreground" style={{ left: `calc(${pct(range.end)}% - 2px)` }} />
            {playing ? <span aria-hidden className="absolute inset-y-0 w-px bg-accent" style={{ left: `${pct(head)}%` }} /> : null}
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <button type="button" onClick={play} aria-label={playing ? "Arrêter l'écoute de l'extrait" : "Écouter l'extrait"} className={`${round} bg-primary text-primary-foreground`}>{playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="size-5" fill="currentColor" />}</button>
            <p className="min-w-0 flex-1 font-semibold" data-testid="extrait-duree">Extrait : {soundClock(range.end - range.start)} <span className="font-normal text-muted-foreground">sur {soundClock(total)}</span></p>
          </div>
          <label className="text-xs text-muted-foreground">Début : {soundClock(range.start)}
            <input type="range" aria-label="Début de l'extrait" min={0} max={total} step={0.1} value={range.start} onChange={(e) => change({ start: Number(e.target.value) })} className="mt-2 w-full accent-primary" />
          </label>
          <label className="text-xs text-muted-foreground">Fin : {soundClock(range.end)}
            <input type="range" aria-label="Fin de l'extrait" min={0} max={total} step={0.1} value={range.end} onChange={(e) => change({ end: Number(e.target.value) })} className="mt-2 w-full accent-primary" />
          </label>
          <p className="text-xs text-muted-foreground">Faites glisser les deux repères sur la forme d'onde, écoutez l'extrait, puis validez : seul ce passage sera ajouté à votre vidéo.</p>
        </div>
      )}
    </div>
  );
}
