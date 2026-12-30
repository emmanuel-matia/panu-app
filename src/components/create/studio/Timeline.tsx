import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { EyeOff, Film, Layers, Mic, Music, Plus, Smile, Sparkles, Type, Video, type LucideIcon } from "lucide-react";

import {
  clampClipTrim, clipLength, clipSpeedAt, dropIndex, MIN_CLIP, moveSpan, patchVideoTrack, PHOTO_MAX_SECONDS, resizeSpan, trackEnd, withLane,
  type AudioTrack, type Clip, type MediaLayer, type Overlay, type Project,
} from "@/lib/editor-rules";
import { FX_BY_ID, type FxSpan } from "@/lib/fx-library";
import { cn } from "@/lib/utils";
import { clock } from "./ui";

export type Pick = { type: "layer" | "overlay" | "track" | "fx"; id: string };
export type RowId = "principale" | "effets" | "superposition" | "texte" | "stickers" | "audio" | "voix";
type Edge = "move" | "start" | "end";

const ROWS: { id: RowId; label: string; icon: LucideIcon; tall?: true }[] = [
  { id: "principale", label: "Vidéo principale", icon: Video, tall: true },
  { id: "effets", label: "Effets", icon: Sparkles },
  { id: "superposition", label: "Superposition", icon: Layers },
  { id: "texte", label: "Texte", icon: Type },
  { id: "stickers", label: "Stickers", icon: Smile },
  { id: "audio", label: "Audio", icon: Music },
  { id: "voix", label: "Voix off", icon: Mic },
];

function Bar({
  left, width, selected, label, onSelect, begin, movable = true, className, style, children,
}: {
  left: number; width: number; selected: boolean; label: string; onSelect: () => void;
  begin: (edge: Edge) => (deltaPx: number) => void; movable?: boolean; className?: string; style?: React.CSSProperties; children?: ReactNode;
}) {
  const drag = useRef<{ x: number; run: (d: number) => void } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    onSelect();
    const edge = ((e.target as HTMLElement).dataset["edge"] as Edge | undefined) ?? "move";
    if (edge === "move" && !movable) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, run: begin(edge) };
  };
  return (
    <div
      role="button" tabIndex={0} aria-label={label} aria-pressed={selected} data-selected={selected}
      onPointerDown={down}
      onPointerMove={(e) => drag.current?.run(e.clientX - drag.current.x)}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(); }}
      className={cn(
        "absolute inset-y-0.5 touch-none overflow-hidden rounded-md border-2 text-[0.6875rem] font-semibold select-none",
        movable ? "cursor-grab" : "cursor-pointer",
        selected ? "border-gold" : "border-transparent",
        className,
      )}
      style={{ left, width: Math.max(14, width), ...style }}
    >
      {children}
      {selected ? (
        <>
          <span data-edge="start" aria-hidden className="absolute inset-y-0 left-0 w-3 cursor-ew-resize rounded-l bg-gold/90" />
          <span data-edge="end" aria-hidden className="absolute inset-y-0 right-0 w-3 cursor-ew-resize rounded-r bg-gold/90" />
        </>
      ) : null}
    </div>
  );
}

function Wave({ peaks, from, to }: { peaks: number[]; from: number; to: number }) {
  const a = Math.floor(from * peaks.length);
  const part = peaks.slice(a, Math.max(a + 2, Math.ceil(to * peaks.length)));
  return (
    <svg aria-hidden viewBox={`0 0 ${part.length} 2`} preserveAspectRatio="none" className="absolute inset-0 size-full opacity-70">
      {part.map((v, i) => <rect key={i} x={i + 0.2} width={0.6} y={1 - Math.max(0.06, v)} height={Math.max(0.12, v * 2)} fill="currentColor" />)}
    </svg>
  );
}

export function Timeline({
  project, total, time, px, thumbs, peaks, clipIndex, lane = 0, pick, showEmpty, onSeek, onPickClip, onPickLane, onMoveClip, onPick, onApply, onAdd,
}: {
  project: Project; total: number; time: number; px: number; thumbs: Record<string, string>; peaks: Record<string, number[]>;
  clipIndex: number; lane?: number; pick: Pick | null; showEmpty: boolean; onPickLane?: (lane: number, index: number) => void;
  onSeek: (t: number) => void; onPickClip: (index: number) => void; onMoveClip: (id: string, to: number) => void; onPick: (p: Pick | null) => void;
  onApply: (fn: (p: Project) => Project, tag?: string) => void; onAdd: (row: RowId) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const width = Math.max(total, 3) * px + 64;
  const texts = project.overlays.filter((o) => o.kind !== "sticker");
  const stickers = project.overlays.filter((o) => o.kind === "sticker");
  const music = project.tracks.filter((t) => t.kind === "musique");
  const voices = project.tracks.filter((t) => t.kind === "voix");
  const filled: Record<RowId, boolean> = {
    principale: true, effets: (project.effects?.length ?? 0) > 0, superposition: project.layers.length > 0, texte: texts.length > 0, stickers: stickers.length > 0,
    audio: music.length > 0, voix: voices.length > 0,
  };
  const rows = ROWS.filter((r) => showEmpty || filled[r.id]);

  // Le curseur de lecture reste visible pendant la lecture.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const x = time * px;
    if (x < el.scrollLeft + 8 || x > el.scrollLeft + el.clientWidth - 48) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.3);
  }, [time, px]);

  const seekAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.min(total, Math.max(0, (e.clientX - r.left) / px)));
  };

  const dragOverlay = (o: Overlay) => (edge: Edge) => (d: number) => {
    const dt = d / px;
    const span = edge === "move" ? moveSpan(o.start, o.end, o.start + dt, total) : resizeSpan(o.start, o.end, edge, (edge === "start" ? o.start : o.end) + dt, total);
    onApply((p) => ({ ...p, overlays: p.overlays.map((x) => (x.id === o.id ? { ...x, ...span } : x)) }), `drag-${o.id}`);
  };
  const dragFx = (f: FxSpan) => (edge: Edge) => (d: number) => {
    const dt = d / px;
    const span = edge === "move" ? moveSpan(f.start, f.end, f.start + dt, total) : resizeSpan(f.start, f.end, edge, (edge === "start" ? f.start : f.end) + dt, total);
    onApply((p) => ({ ...p, effects: (p.effects ?? []).map((x) => (x.id === f.id ? { ...x, ...span } : x)) }), `drag-${f.id}`);
  };
  const dragLayer = (l: MediaLayer) => (edge: Edge) => (d: number) => {
    const dt = d / px;
    let next: Partial<MediaLayer>;
    if (edge === "move") next = moveSpan(l.start, l.end, l.start + dt, total);
    else if (edge === "start") {
      const lowest = l.kind === "video" ? l.start - l.inPoint : 0;
      const s = resizeSpan(l.start, l.end, "start", Math.max(lowest, l.start + dt), total);
      next = { ...s, ...(l.kind === "video" ? { inPoint: Math.max(0, l.inPoint + (s.start - l.start)) } : {}) };
    } else {
      const highest = l.kind === "video" && l.duration > 0 ? l.start + (l.duration - l.inPoint) : total;
      next = resizeSpan(l.start, l.end, "end", Math.min(highest, l.end + dt), total);
    }
    onApply((p) => ({ ...p, layers: p.layers.map((x) => (x.id === l.id ? { ...x, ...next } : x)) }), `drag-${l.id}`);
  };
  const dragTrack = (tr: AudioTrack) => (edge: Edge) => (d: number) => {
    const dt = d / px;
    const len = trackEnd(tr, total) - tr.at;
    const start = tr.start ?? 0;
    let next: Partial<AudioTrack>;
    if (edge === "move") next = { at: Math.min(Math.max(0, tr.at + dt), Math.max(0, total - MIN_CLIP)) };
    else if (edge === "start") {
      const shift = Math.min(Math.max(dt, -Math.min(start, tr.at)), len - MIN_CLIP);
      next = { at: tr.at + shift, start: start + shift, length: len - shift };
    } else {
      const most = tr.duration !== undefined ? tr.duration - start : Math.max(len, total - tr.at);
      next = { length: Math.min(most, Math.max(MIN_CLIP, len + dt)) };
    }
    onApply((p) => ({ ...p, tracks: p.tracks.map((x) => (x.id === tr.id ? { ...x, ...next } : x)) }), `drag-${tr.id}`);
  };
  /** Nouveau découpage d'une séquence dont un bord est tiré de `d` pixels (la vitesse au bord tiré convertit l'écran en fichier). */
  const trimmed = (c: Clip, edge: Edge, d: number) => {
    const dt = (d / px) * clipSpeedAt(c, edge === "start" ? c.start : c.end);
    return c.kind === "photo"
      ? (edge === "end" ? { end: Math.min(PHOTO_MAX_SECONDS, Math.max(1, c.end + dt)) } : null)
      : edge === "start" ? clampClipTrim(Math.min(c.start + dt, c.end - MIN_CLIP), c.end, c.duration) : clampClipTrim(c.start, Math.max(c.end + dt, c.start + MIN_CLIP), c.duration);
  };
  const dragClip = (c: Clip, index: number) => (edge: Edge) => (d: number) => {
    if (edge === "move") return onMoveClip(c.id, dropIndex(project.clips, index, d / px));
    const next = trimmed(c, edge, d);
    if (next) onApply((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, ...next } : x)) }), `drag-${c.id}`);
  };
  // Piste supplémentaire : glisser une séquence déplace toute la piste dans le temps ; ses bords la raccourcissent.
  const dragLaneClip = (trackId: string, at: number, n: number, c: Clip) => (edge: Edge) => (d: number) => {
    if (edge === "move") return onApply((p) => patchVideoTrack(p, trackId, (t) => ({ ...t, at: Math.min(Math.max(0, at + d / px), Math.max(0, total - MIN_CLIP)) })), `piste-${trackId}`);
    const next = trimmed(c, edge, d);
    if (next) onApply((p) => withLane(p, n, (clips) => clips.map((x) => (x.id === c.id ? { ...x, ...next } : x))), `drag-${c.id}`);
  };
  const extra = project.videoTracks ?? [];
  const markers = project.markers ?? [];

  const overlayBar = (o: Overlay) => (
    <Bar key={o.id} left={o.start * px} width={(o.end - o.start) * px} selected={pick?.id === o.id} label={`${o.kind === "sticker" ? "Sticker" : "Texte"} ${o.content.split("\n")[0] ?? ""}`}
      onSelect={() => onPick({ type: "overlay", id: o.id })} begin={dragOverlay(o)} className="bg-primary text-primary-foreground">
      <span className="flex h-full items-center gap-1 truncate px-3.5">{o.kind === "sticker" ? o.content : <><Type className="size-3 shrink-0" /><span className="truncate">{o.content.split("\n")[0]}</span></>}</span>
    </Bar>
  );
  const trackBar = (tr: AudioTrack) => {
    const end = trackEnd(tr, total);
    const wave = peaks[tr.src];
    const dur = tr.duration ?? 0;
    return (
      <Bar key={tr.id} left={tr.at * px} width={(end - tr.at) * px} selected={pick?.id === tr.id} label={`Son ${tr.name}`}
        onSelect={() => onPick({ type: "track", id: tr.id })} begin={dragTrack(tr)}
        className={cn("text-primary-foreground", tr.kind === "voix" ? "bg-electric" : "bg-primary/80")}>
        {wave && dur > 0 ? <Wave peaks={wave} from={(tr.start ?? 0) / dur} to={((tr.start ?? 0) + (end - tr.at)) / dur} /> : null}
        <span className="relative flex h-full items-center gap-1 truncate px-3.5">{tr.kind === "voix" ? <Mic className="size-3 shrink-0" /> : <Music className="size-3 shrink-0" />}<span className="truncate">{tr.name}</span></span>
      </Bar>
    );
  };

  const step = px >= 56 ? 1 : px >= 28 ? 2 : px >= 12 ? 5 : 10;
  const ticks: number[] = [];
  for (let s = 0; s <= Math.max(total, 3); s += step) ticks.push(s);
  let offset = 0;

  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-xl border border-border bg-card" aria-label="Timeline du montage">
      <div className="border-r border-border">
        <div className="h-6" />
        {rows.flatMap((r) => [
          <div key={r.id} className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-t border-border px-2 lg:w-44", r.tall ? "h-14" : "h-9")}>
            <r.icon className="size-4 text-muted-foreground" />
            <span className="hidden truncate text-xs font-medium lg:block">{r.label}</span>
            <button type="button" aria-label={`Ajouter : ${r.label}`} onClick={() => onAdd(r.id)} className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
              <Plus className="size-4" />
            </button>
          </div>,
          ...(r.id === "principale" ? extra.map((tr, n) => (
            <div key={tr.id} className="grid h-11 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-t border-border px-2 lg:w-44" title={tr.name}>
              <Film className="size-4 text-accent" />
              <span className="hidden truncate text-xs font-medium lg:block">{tr.name}</span>
              <span className="flex size-7 items-center justify-center text-[0.625rem] font-bold text-muted-foreground">{tr.hidden ? <EyeOff className="size-3.5" /> : `V${n + 2}`}</span>
            </div>
          )) : []),
        ])}
      </div>
      <div ref={scroller} className="overflow-x-auto overscroll-x-contain">
        <div className="relative" style={{ width }}>
          <div className="relative h-6 cursor-pointer touch-none" aria-label="Graduations" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekAt(e); }} onPointerMove={(e) => { if (e.buttons === 1) seekAt(e); }}>
            {ticks.map((s) => (
              <span key={s} className="absolute top-0 h-full border-l border-border pl-1 text-[0.625rem] tabular-nums text-muted-foreground" style={{ left: s * px }}>{clock(s)}</span>
            ))}
            {markers.map((m) => <span key={m} aria-hidden data-testid="repere" className="absolute bottom-0 h-2.5 w-0.5 rounded-full bg-gold" style={{ left: m * px }} />)}
          </div>
          {rows.flatMap((r) => [
            <div key={r.id} className={cn("relative border-t border-border", r.tall ? "h-14" : "h-9")} onPointerDown={(e) => { if (e.target === e.currentTarget) onPick(null); }}>
              {r.id === "principale" ? project.clips.map((c, i) => {
                const left = offset * px;
                const len = clipLength(c);
                offset += len;
                const thumb = thumbs[c.src];
                return (
                  <Bar key={c.id} left={left} width={len * px} selected={!pick && lane === 0 && i === clipIndex} movable={project.clips.length > 1} label={`Séquence ${i + 1} : ${c.name}`}
                    onSelect={() => onPickClip(i)} begin={dragClip(c, i)} className="bg-muted"
                    style={thumb ? { backgroundImage: `url("${thumb}")`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x" } : {}}>
                    <span className="absolute right-3.5 bottom-0.5 rounded bg-background/75 px-1 text-[0.625rem] tabular-nums">{len.toFixed(1)} s</span>
                  </Bar>
                );
              }) : null}
              {r.id === "effets" ? (project.effects ?? []).map((f) => (
                <Bar key={f.id} left={f.start * px} width={(f.end - f.start) * px} selected={pick?.id === f.id} label={`Effet ${FX_BY_ID.get(f.fx)?.label ?? ""}`}
                  onSelect={() => onPick({ type: "fx", id: f.id })} begin={dragFx(f)} className="bg-gold/80 text-background">
                  <span className="flex h-full items-center gap-1 truncate px-3.5"><Sparkles className="size-3 shrink-0" /><span className="truncate">{FX_BY_ID.get(f.fx)?.label}</span></span>
                </Bar>
              )) : null}
              {r.id === "superposition" ? project.layers.map((l) => (
                <Bar key={l.id} left={l.start * px} width={(l.end - l.start) * px} selected={pick?.id === l.id} label={`Superposition ${l.name}`}
                  onSelect={() => onPick({ type: "layer", id: l.id })} begin={dragLayer(l)} className="bg-accent text-accent-foreground"
                  style={thumbs[l.src] ? { backgroundImage: `url("${thumbs[l.src]}")`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x" } : {}}>
                  {thumbs[l.src] ? null : <span className="flex h-full items-center truncate px-3.5">{l.name}</span>}
                </Bar>
              )) : null}
              {r.id === "texte" ? texts.map(overlayBar) : null}
              {r.id === "stickers" ? stickers.map(overlayBar) : null}
              {r.id === "audio" ? music.map(trackBar) : null}
              {r.id === "voix" ? voices.map(trackBar) : null}
            </div>,
            ...(r.id === "principale" ? extra.map((tr, n) => {
              let at = tr.at;
              return (
                <div key={tr.id} className={cn("relative h-11 border-t border-border", tr.hidden ? "opacity-45" : "")} aria-label={tr.name}>
                  {tr.clips.map((c, i) => {
                    const left = at * px;
                    const len = clipLength(c);
                    at += len;
                    const thumb = thumbs[c.src];
                    return (
                      <Bar key={c.id} left={left} width={len * px} selected={!pick && lane === n + 1 && i === clipIndex} label={`${tr.name}, séquence ${i + 1} : ${c.name}`}
                        onSelect={() => onPickLane?.(n + 1, i)} begin={dragLaneClip(tr.id, tr.at, n + 1, c)} className="bg-accent/40"
                        style={thumb ? { backgroundImage: `url("${thumb}")`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x" } : {}}>
                        <span className="absolute right-3.5 bottom-0.5 rounded bg-background/75 px-1 text-[0.625rem] tabular-nums">{len.toFixed(1)} s</span>
                      </Bar>
                    );
                  })}
                </div>
              );
            }) : []),
          ])}
          {markers.map((m) => <span key={`l${m}`} aria-hidden className="pointer-events-none absolute top-6 bottom-0 w-px bg-gold/25" style={{ left: m * px }} />)}
          <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-foreground" style={{ left: time * px }}>
            <span className="absolute -left-[5px] top-0 size-3 rounded-b-full bg-primary" />
          </div>
        </div>
      </div>
    </div>
  );
}
