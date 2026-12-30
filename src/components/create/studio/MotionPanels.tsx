import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Crosshair, Eye, EyeOff, Hand, Pencil, Plus, Rewind, Smile, Trash2, Type, Volume2, VolumeX } from "lucide-react";

import { clipLength, SPEEDS, type AudioTrack, type Clip, type VideoTrack } from "@/lib/editor-rules";
import {
  BEAT_FX_LABELS, BLUR_LABELS, DISTORT_LABELS, maskAt, maskRaw, PARALLAX_LABELS, RAMP_MAX, RAMP_MAX_POINTS, RAMP_MIN, RAMP_PRESETS, rampPreset,
  simplifyPath, smoothClosed, sortRamp, speedAt, STAB_LEVELS, stabFix,
  type BeatFx, type BeatFxType, type BlurMode, type Distort, type DistortType, type DrawnMask, type Follow, type MotionBlur, type ObjectTrack,
  type Parallax, type ParallaxMove, type SpeedPoint, type Stab, type StabLevel,
} from "@/lib/motion-engine";
import { cn } from "@/lib/utils";

import { Chip, Range } from "./ui";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </div>
  );
}

/** Analyse en cours sur l'appareil : avancement et arrêt. */
export type Busy = { label: string; done: number } | null;
export function BusyBar({ busy, onCancel }: { busy: Busy; onCancel: () => void }) {
  if (!busy) return null;
  const pct = Math.round(busy.done * 100);
  return (
    <div role="status" className="space-y-1.5 rounded-xl border border-border p-3">
      <p className="text-sm font-semibold">{busy.label} <span className="tabular-nums text-muted-foreground">{pct} %</span></p>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={busy.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <Chip onClick={onCancel}>Arrêter</Chip>
    </div>
  );
}

// ───────────────────────── Vitesse ─────────────────────────

const CW = 300, CH = 120;
const speedY = (v: number) => CH - 10 - (Math.log(Math.min(RAMP_MAX, Math.max(RAMP_MIN, v)) / RAMP_MIN) / Math.log(RAMP_MAX / RAMP_MIN)) * (CH - 20);
const ySpeed = (y: number) => RAMP_MIN * Math.pow(RAMP_MAX / RAMP_MIN, Math.min(1, Math.max(0, (CH - 10 - y) / (CH - 20))));

export function SpeedPanel({
  clip, source, busy, undoReverse, onSpeed, onRamp, onReverse, onCancel,
}: {
  clip: Clip; /** Instant du fichier sous le curseur de lecture ; null si le curseur est ailleurs. */ source: number | null; busy: Busy;
  /** Vrai quand l'original de cette séquence inversée est encore disponible. */ undoReverse: boolean;
  onSpeed: (s: number) => void; onRamp: (ramp: SpeedPoint[] | null, tag?: string) => void; onReverse: () => void; onCancel: () => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const ramp = clip.ramp ?? [];
  const span = Math.max(0.01, clip.end - clip.start);
  const tx = (t: number) => ((t - clip.start) / span) * CW;
  const at = (e: PointerEvent<Element>) => {
    const r = svg.current!.getBoundingClientRect();
    return { t: clip.start + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * span, v: Math.round(ySpeed(((e.clientY - r.top) / r.height) * CH) * 20) / 20 };
  };
  const line = ramp.length
    ? `M0 ${speedY(speedAt(ramp, clip.start))} ${ramp.filter((p) => p.t >= clip.start && p.t <= clip.end).map((p) => `L${tx(p.t)} ${speedY(p.v)}`).join(" ")} L${CW} ${speedY(speedAt(ramp, clip.end))}`
    : `M0 ${speedY(clip.speed)} L${CW} ${speedY(clip.speed)}`;
  const move = (i: number, e: PointerEvent<Element>) => {
    const p = at(e);
    const lo = (ramp[i - 1]?.t ?? clip.start - 0.05) + 0.05, hi = (ramp[i + 1]?.t ?? clip.end + 0.05) - 0.05;
    onRamp(ramp.map((x, k) => (k === i ? { t: Math.min(hi, Math.max(lo, p.t)), v: p.v } : x)), "ramp");
  };
  const add = (t: number, v: number) => {
    if (ramp.length >= RAMP_MAX_POINTS) return;
    const next = sortRamp([...ramp, { t, v }]);
    onRamp(next);
    setSel(next.findIndex((p) => p.t === t));
  };
  const chosen = sel !== null ? ramp[sel] : undefined;
  return (
    <>
      <Group title="Vitesse constante">
        <div className="flex flex-wrap gap-2">
          {SPEEDS.map((s) => <Chip key={s} active={!ramp.length && clip.speed === s} label={`Vitesse ${s}×`} onClick={() => { setSel(null); onSpeed(s); }}>{s}×</Chip>)}
        </div>
      </Group>
      <Group title="Vitesse progressive (speed ramp)">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {RAMP_PRESETS.map((p) => <Chip key={p.id} label={`Courbe : ${p.label}`} onClick={() => { setSel(null); onRamp(rampPreset(p.id, clip.start, clip.end)); }}>{p.label}</Chip>)}
        </div>
        <svg
          ref={svg} viewBox={`0 0 ${CW} ${CH}`} preserveAspectRatio="none" role="img" aria-label="Courbe de vitesse de la séquence"
          className="h-36 w-full touch-none rounded-xl border border-border bg-background"
          onPointerDown={(e) => { if (e.target === e.currentTarget) { const p = at(e); add(p.t, p.v); } }}
          onPointerMove={(e) => { if (drag.current !== null) move(drag.current, e); }}
          onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        >
          {[0.25, 1, 2, 4].map((v) => (
            <g key={v} pointerEvents="none">
              <line x1={0} x2={CW} y1={speedY(v)} y2={speedY(v)} className={v === 1 ? "stroke-muted-foreground" : "stroke-border"} strokeWidth={v === 1 ? 1 : 0.5} strokeDasharray={v === 1 ? "4 3" : undefined} />
              <text x={3} y={speedY(v) - 2} className="fill-muted-foreground" fontSize={8}>{v}×</text>
            </g>
          ))}
          <path d={line} fill="none" className="stroke-primary" strokeWidth={2.5} pointerEvents="none" vectorEffect="non-scaling-stroke" />
          {source !== null ? <line x1={tx(source)} x2={tx(source)} y1={0} y2={CH} className="stroke-foreground" strokeWidth={1} pointerEvents="none" /> : null}
          {ramp.map((p, i) => (
            <g key={i}>
              <circle cx={tx(p.t)} cy={speedY(p.v)} r={5} className={sel === i ? "fill-gold" : "fill-primary"} pointerEvents="none" />
              <circle
                cx={tx(p.t)} cy={speedY(p.v)} r={14} fill="transparent" role="button" aria-label={`Point de vitesse ${i + 1} : ${p.v.toFixed(2)}×`} className="cursor-grab"
                onPointerDown={(e) => { e.stopPropagation(); svg.current?.setPointerCapture(e.pointerId); drag.current = i; setSel(i); }}
              />
            </g>
          ))}
        </svg>
        <div className="flex flex-wrap gap-2">
          <Chip disabled={source === null || ramp.length >= RAMP_MAX_POINTS} onClick={() => source !== null && add(source, ramp.length ? speedAt(ramp, source) : clip.speed)}><Plus className="mr-1 inline size-4" />Ajouter un point au curseur</Chip>
          {chosen && sel !== null ? <Chip onClick={() => { onRamp(ramp.filter((_, i) => i !== sel)); setSel(null); }}><Trash2 className="mr-1 inline size-4" />Retirer ce point</Chip> : null}
          {ramp.length ? <Chip onClick={() => { onRamp(null); setSel(null); }}>Revenir à une vitesse constante</Chip> : null}
        </div>
        {chosen && sel !== null ? (
          <Range label="Vitesse du point" min={RAMP_MIN} max={RAMP_MAX} step={0.05} value={chosen.v} show={`${chosen.v.toFixed(2)}×`} onChange={(v) => onRamp(ramp.map((x, i) => (i === sel ? { ...x, v } : x)), "ramp")} />
        ) : null}
        <p className="text-xs text-muted-foreground" data-testid="duree-vitesse">
          {ramp.length ? `${ramp.length} point${ramp.length > 1 ? "s" : ""} · ` : ""}Durée de la séquence : {clipLength(clip).toFixed(1)} s pour {span.toFixed(1)} s filmées.
          {ramp.length ? " Touchez la courbe pour ajouter un point, faites glisser un point pour ralentir (vers le bas) ou accélérer (vers le haut)." : " Choisissez une courbe ou touchez le graphique pour poser un premier point."}
        </p>
      </Group>
      <Group title="Lecture inversée">
        <Chip active={Boolean(clip.reversed)} disabled={Boolean(busy)} label="Inverser la lecture" onClick={onReverse}>
          <Rewind className="mr-1 inline size-4" />{clip.reversed ? (undoReverse ? "Remettre à l'endroit" : "Inverser à nouveau") : "Inverser la lecture"}
        </Chip>
        <BusyBar busy={busy} onCancel={onCancel} />
        <p className="text-xs text-muted-foreground">PANU fabrique sur ce téléphone une copie de la séquence lue à l'envers, son compris (20 s au plus). Elle remplace la séquence dans le montage et s'exporte comme une vidéo normale.</p>
      </Group>
    </>
  );
}

// ───────────────────────── Stabilisation, flous, distorsion, parallaxe ─────────────────────────

export function MotionPanel({
  clip, busy, shake, onMeasure, onStab, onBlur, onDistort, onParallax, onCancel,
}: {
  clip: Clip; busy: Busy; /** Tremblement mesuré (fraction de l'image), quand il vient de l'être. */ shake: number | null;
  onMeasure: () => void; onStab: (s: Stab | null, tag?: string) => void; onBlur: (b: MotionBlur | null, tag?: string) => void;
  onDistort: (d: Distort | null, tag?: string) => void; onParallax: (p: Parallax | null, tag?: string) => void; onCancel: () => void;
}) {
  const stab = clip.stab;
  const blur = clip.mblur;
  const dis = clip.distort;
  const par = clip.parallax;
  return (
    <>
      {clip.kind === "video" ? (
        <Group title="Stabilisation">
          {stab ? (
            <>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(STAB_LEVELS) as StabLevel[]).map((l) => <Chip key={l} active={stab.level === l} label={`Stabilisation : ${STAB_LEVELS[l].label}`} onClick={() => onStab({ ...stab, level: l })}>{STAB_LEVELS[l].label}</Chip>)}
              </div>
              <Range label="Intensité" min={0} max={1} step={0.05} value={stab.amount} show={`${Math.round(stab.amount * 100)} %`} onChange={(v) => onStab({ ...stab, amount: v }, "stab")} />
              <p className="text-xs text-muted-foreground" data-testid="recadrage">
                Recadrage : l'image est agrandie de {Math.round((stabFix(stab).zoom - 1) * 100)} % pour cacher les bords découverts.
                {shake !== null ? ` Tremblement mesuré : ${(shake * 100).toFixed(1)} % de l'image.` : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                <Chip disabled={Boolean(busy)} onClick={onMeasure}>Mesurer à nouveau</Chip>
                <Chip onClick={() => onStab(null)}><Trash2 className="mr-1 inline size-4" />Retirer la stabilisation</Chip>
              </div>
            </>
          ) : <Chip disabled={Boolean(busy)} onClick={onMeasure}>Mesurer les tremblements et stabiliser</Chip>}
          <BusyBar busy={busy} onCancel={onCancel} />
          <p className="text-xs text-muted-foreground">PANU mesure le déplacement de l'image sur ce téléphone, puis la recale. Corrige les secousses de haut en bas et de gauche à droite, pas les rotations de l'appareil.</p>
        </Group>
      ) : null}

      <Group title="Flou de mouvement">
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={!blur} label="Flou de mouvement : aucun" onClick={() => onBlur(null)}>Aucun</Chip>
          {(Object.keys(BLUR_LABELS) as BlurMode[]).map((m) => (
            <Chip key={m} active={blur?.mode === m} label={`Flou de mouvement : ${BLUR_LABELS[m].label}`} onClick={() => onBlur({ mode: m, amount: blur?.amount ?? 0.6, angle: blur?.angle ?? 0 })}>{BLUR_LABELS[m].label}</Chip>
          ))}
        </div>
        {blur ? (
          <>
            <Range label="Intensité" min={0.05} max={1} step={0.05} value={blur.amount} show={`${Math.round(blur.amount * 100)} %`} onChange={(v) => onBlur({ ...blur, amount: v }, "mblur")} />
            {blur.mode === "directionnel" ? <Range label="Direction" min={0} max={180} step={5} value={blur.angle} show={`${blur.angle}°`} onChange={(v) => onBlur({ ...blur, angle: v }, "mblur")} /> : null}
            <p className="text-xs text-muted-foreground">{BLUR_LABELS[blur.mode].detail}</p>
          </>
        ) : null}
      </Group>

      <Group title="Distorsion">
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={!dis} label="Distorsion : aucune" onClick={() => onDistort(null)}>Aucune</Chip>
          {(Object.keys(DISTORT_LABELS) as DistortType[]).map((t) => (
            <Chip key={t} active={dis?.type === t} label={`Distorsion : ${DISTORT_LABELS[t].label}`} onClick={() => onDistort({ type: t, amount: dis?.amount ?? 0.6, ...(dis?.speed !== undefined ? { speed: dis.speed } : {}) })}>{DISTORT_LABELS[t].label}</Chip>
          ))}
        </div>
        {dis ? (
          <>
            <Range label="Intensité" min={0.05} max={1} step={0.05} value={dis.amount} show={`${Math.round(dis.amount * 100)} %`} onChange={(v) => onDistort({ ...dis, amount: v }, "dist")} />
            {DISTORT_LABELS[dis.type].animated ? <Range label="Vitesse" min={0} max={2} step={0.1} value={dis.speed ?? 1} show={`${(dis.speed ?? 1).toFixed(1)}×`} onChange={(v) => onDistort({ ...dis, speed: v }, "dist")} /> : null}
            {DISTORT_LABELS[dis.type].animated ? <p className="text-xs text-muted-foreground">Cette déformation ondule pendant la lecture.</p> : null}
          </>
        ) : null}
      </Group>

      {clip.kind === "photo" ? (
        <Group title="Parallaxe 3D">
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Chip active={!par} label="Parallaxe : aucune" onClick={() => onParallax(null)}>Aucune</Chip>
            {(Object.keys(PARALLAX_LABELS) as ParallaxMove[]).map((m) => (
              <Chip key={m} active={par?.move === m} label={`Parallaxe : ${PARALLAX_LABELS[m]}`} onClick={() => onParallax({ move: m, depth: par?.depth ?? 0.7, speed: par?.speed ?? 1 })}>{PARALLAX_LABELS[m]}</Chip>
            ))}
          </div>
          {par ? (
            <>
              <Range label="Profondeur" min={0.1} max={1} step={0.05} value={par.depth} show={`${Math.round(par.depth * 100)} %`} onChange={(v) => onParallax({ ...par, depth: v }, "par")} />
              <Range label="Vitesse" min={0.3} max={2} step={0.1} value={par.speed} show={`${par.speed.toFixed(1)}×`} onChange={(v) => onParallax({ ...par, speed: v }, "par")} />
            </>
          ) : null}
          <p className="text-xs text-muted-foreground">La photo est séparée en plans : la personne détectée passe devant, le décor derrière, et chaque plan se déplace à sa propre vitesse quand la caméra virtuelle bouge. Sans personne sur la photo, la profondeur est estimée d'après le cadrage (le bas plus proche que le haut). Lancez la lecture pour voir le mouvement.</p>
        </Group>
      ) : null}
    </>
  );
}

// ───────────────────────── Suivi ─────────────────────────

export function TrackingPanel({
  clip, picking, busy, hands, onPickMode, onDelete, onAttach, onCancel,
}: {
  /** Séquence vidéo de la piste principale ; null quand la sélection ne permet pas le suivi d'objet. */ clip: Clip | null;
  picking: boolean; busy: Busy; /** État du suivi des mains sur cet appareil. */ hands: "inactif" | "chargement" | "pret" | "erreur";
  onPickMode: (on: boolean) => void; onDelete: (id: string) => void; onAttach: (kind: "texte" | "sticker", follow: Follow) => void; onCancel: () => void;
}) {
  const tracks: ObjectTrack[] = clip?.tracks ?? [];
  return (
    <>
      <Group title="Suivi d'un objet">
        {clip ? (
          <>
            <Chip active={picking} disabled={Boolean(busy) || tracks.length >= 4} onClick={() => onPickMode(!picking)}><Crosshair className="mr-1 inline size-4" />{picking ? "Touchez l'objet dans l'aperçu…" : "Choisir un objet à suivre"}</Chip>
            <BusyBar busy={busy} onCancel={onCancel} />
            {tracks.map((tr) => (
              <div key={tr.id} className="space-y-2 rounded-xl border border-border p-3">
                <p className="text-sm font-semibold">{tr.name} <span className="font-normal text-muted-foreground">· suivi sur {(tr.pts.length * tr.step).toFixed(1)} s</span></p>
                <div className="flex flex-wrap gap-2">
                  <Chip label={`Accrocher un texte à ${tr.name}`} onClick={() => onAttach("texte", { type: "objet", clip: clip.id, track: tr.id })}><Type className="mr-1 inline size-4" />Texte</Chip>
                  <Chip label={`Accrocher un sticker à ${tr.name}`} onClick={() => onAttach("sticker", { type: "objet", clip: clip.id, track: tr.id })}><Smile className="mr-1 inline size-4" />Sticker</Chip>
                  <Chip label={`Supprimer le suivi ${tr.name}`} onClick={() => onDelete(tr.id)}><Trash2 className="mr-1 inline size-4" />Supprimer</Chip>
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Placez le curseur sur une image où l'objet est bien visible, puis touchez-le. PANU cherche ce motif image par image, en avant et en arrière. Un point doré montre l'objet suivi dans l'aperçu.</p>
          </>
        ) : <p className="text-sm text-muted-foreground">Sélectionnez une séquence vidéo de la piste principale pour y suivre un objet.</p>}
      </Group>
      <Group title="Mains et visage">
        <div className="flex flex-wrap gap-2">
          <Chip label="Sticker sur la main" onClick={() => onAttach("sticker", { type: "main" })}><Hand className="mr-1 inline size-4" />Sticker sur la main</Chip>
          <Chip label="Texte sur la main" onClick={() => onAttach("texte", { type: "main" })}><Type className="mr-1 inline size-4" />Texte sur la main</Chip>
          <Chip label="Sticker sur le visage" onClick={() => onAttach("sticker", { type: "visage" })}><Smile className="mr-1 inline size-4" />Sticker sur le visage</Chip>
        </div>
        {hands === "chargement" ? <p role="status" className="text-xs text-muted-foreground">Chargement du suivi des mains sur l'appareil…</p> : null}
        {hands === "erreur" ? <p role="alert" className="text-xs text-destructive">Suivi des mains indisponible sur cet appareil ou sans connexion : l'élément accroché ne s'affichera pas.</p> : null}
        <p className="text-xs text-muted-foreground">L'élément suit le bout de l'index (ou la paume) ou le visage, et n'apparaît que lorsque la main ou le visage est visible. Vous pouvez aussi accrocher un texte, un sticker ou une superposition déjà posés depuis leur propre outil.</p>
      </Group>
    </>
  );
}

/** Accrochage d'un texte, d'un sticker ou d'une superposition à une cible suivie, et flou de mouvement de l'élément. */
export function FollowGroup({
  follow, mblur, targets, onFollow, onBlur,
}: {
  follow: Follow | undefined; mblur: number | undefined; targets: { label: string; follow: Follow }[];
  onFollow: (f: Follow | null) => void; onBlur: (v: number) => void;
}) {
  const same = (a: Follow | undefined, b: Follow) => Boolean(a) && JSON.stringify({ ...a, point: (a as { point?: string }).point ?? "index" }) === JSON.stringify({ ...b, point: (b as { point?: string }).point ?? "index" });
  const fixed: { label: string; follow: Follow }[] = [
    { label: "Main (index)", follow: { type: "main" } }, { label: "Main (paume)", follow: { type: "main", point: "paume" } }, { label: "Visage", follow: { type: "visage" } },
  ];
  return (
    <Group title="Suivi et mouvement">
      <div className="flex gap-2 overflow-x-auto pb-1">
        <Chip active={!follow} label="Accrocher à : rien" onClick={() => onFollow(null)}>Libre</Chip>
        {[...targets, ...fixed].map((t) => <Chip key={t.label} active={same(follow, t.follow)} label={`Accrocher à : ${t.label}`} onClick={() => onFollow(t.follow)}>{t.label}</Chip>)}
      </div>
      {follow ? <p className="text-xs text-muted-foreground">L'élément reste accroché à sa cible ; déplacez-le dans l'aperçu pour régler son écart. Il disparaît quand la cible n'est pas visible.</p> : null}
      <Range label="Flou de mouvement" min={0} max={1} step={0.05} value={mblur ?? 0} show={`${Math.round((mblur ?? 0) * 100)} %`} onChange={onBlur} />
    </Group>
  );
}

// ───────────────────────── Masque dessiné ─────────────────────────

export type MaskMode = "dessin" | "points" | null;

export function DrawnMaskGroup({
  mask, mode, onMode, onMask,
}: { mask: DrawnMask | undefined; mode: MaskMode; onMode: (m: MaskMode) => void; onMask: (m: DrawnMask | null, tag?: string) => void }) {
  return (
    <Group title="Masque dessiné à la main">
      <div className="flex flex-wrap gap-2">
        <Chip active={mode === "dessin"} label="Dessiner un masque" onClick={() => onMode(mode === "dessin" ? null : "dessin")}><Pencil className="mr-1 inline size-4" />{mask ? "Redessiner" : "Dessiner un masque"}</Chip>
        {mask ? <Chip active={mode === "points"} label="Modifier les contours" onClick={() => onMode(mode === "points" ? null : "points")}>Modifier les contours</Chip> : null}
        {mask ? <Chip label="Arrondir le contour" disabled={mask.pts.length > 60} onClick={() => onMask({ ...mask, pts: simplifyPath(smoothClosed(mask.pts), 0.004) })}>Arrondir</Chip> : null}
        {mask ? <Chip active={Boolean(mask.invert)} label="Inverser le masque" onClick={() => { const { invert: _i, ...rest } = mask; onMask(mask.invert ? rest : { ...rest, invert: true }); }}>{mask.invert ? "Zone cachée" : "Zone visible"}</Chip> : null}
        {mask ? <Chip label="Retirer le masque dessiné" onClick={() => { onMode(null); onMask(null); }}><Trash2 className="mr-1 inline size-4" />Retirer</Chip> : null}
      </div>
      {mode === "dessin" ? <p role="status" className="text-xs font-semibold text-accent">Tracez le contour avec le doigt sur la superposition, dans l'aperçu, puis relevez le doigt.</p> : null}
      {mode === "points" ? <p role="status" className="text-xs font-semibold text-accent">Faites glisser les points dorés dans l'aperçu pour corriger le contour.</p> : null}
      {mask ? (
        <>
          <Range label="Bord progressif" min={0} max={1} step={0.05} value={mask.feather ?? 0} show={`${Math.round((mask.feather ?? 0) * 100)} %`} onChange={(v) => onMask({ ...mask, feather: v }, "mfeather")} />
          <Range label="Taille" min={0.3} max={2.5} step={0.05} value={mask.scale ?? 1} show={`${Math.round((mask.scale ?? 1) * 100)} %`} onChange={(v) => onMask({ ...mask, scale: v }, "mscale")} />
          <Range label="Position ↔" min={-0.6} max={0.6} step={0.01} value={mask.x ?? 0} show={`${Math.round((mask.x ?? 0) * 100)}`} onChange={(v) => onMask({ ...mask, x: v }, "mx")} />
          <Range label="Position ↕" min={-0.6} max={0.6} step={0.01} value={mask.y ?? 0} show={`${Math.round((mask.y ?? 0) * 100)}`} onChange={(v) => onMask({ ...mask, y: v }, "my")} />
          <Chip active={Boolean(mask.to)} label="Animer le masque" onClick={() => { const { to: _t, ...rest } = mask; onMask(mask.to ? rest : { ...rest, to: { x: (mask.x ?? 0) + 0.2, y: mask.y ?? 0, scale: mask.scale ?? 1 } }); }}>Animer le masque</Chip>
          {mask.to ? (
            <>
              <Range label="Taille à la fin" min={0.3} max={2.5} step={0.05} value={mask.to.scale} show={`${Math.round(mask.to.scale * 100)} %`} onChange={(v) => onMask({ ...mask, to: { ...mask.to!, scale: v } }, "mto")} />
              <Range label="Fin ↔" min={-0.6} max={0.6} step={0.01} value={mask.to.x} show={`${Math.round(mask.to.x * 100)}`} onChange={(v) => onMask({ ...mask, to: { ...mask.to!, x: v } }, "mto")} />
              <Range label="Fin ↕" min={-0.6} max={0.6} step={0.01} value={mask.to.y} show={`${Math.round(mask.to.y * 100)}`} onChange={(v) => onMask({ ...mask, to: { ...mask.to!, y: v } }, "mto")} />
              <p className="text-xs text-muted-foreground">Le masque glisse de son réglage de départ à celui de fin pendant la durée de la superposition.</p>
            </>
          ) : null}
        </>
      ) : <p className="text-xs text-muted-foreground">Seule la zone tracée de la photo ou de la vidéo reste visible (ou devient cachée). Le masque dessiné remplace la forme choisie plus haut.</p>}
    </Group>
  );
}

/** Calque posé sur l'aperçu pour tracer un masque ou déplacer ses points. `box` est le cadre affiché de la superposition (fractions de l'aperçu). */
export function MaskStage({
  box, frame, mode, mask, progress, onDrawn, onPoints,
}: {
  box: { x: number; y: number; hw: number; hh: number; rotation: number }; frame: { left: number; top: number; w: number; h: number };
  mode: Exclude<MaskMode, null>; mask: DrawnMask | undefined; progress: number;
  onDrawn: (pts: [number, number][]) => void; onPoints: (pts: [number, number][]) => void;
}) {
  const [trace, setTrace] = useState<[number, number][]>([]);
  const drawing = useRef(false);
  const handle = useRef<number | null>(null);
  const rot = (box.rotation * Math.PI) / 180;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const toLayer = (fx: number, fy: number): [number, number] => {
    const px = (fx - box.x) * frame.w, py = (fy - box.y) * frame.h;
    return [(px * cos + py * sin) / (2 * box.hw * frame.w) + 0.5, (-px * sin + py * cos) / (2 * box.hh * frame.h) + 0.5];
  };
  const toFrame = (lx: number, ly: number): [number, number] => {
    const rx = (lx - 0.5) * 2 * box.hw * frame.w, ry = (ly - 0.5) * 2 * box.hh * frame.h;
    return [box.x + (rx * cos - ry * sin) / frame.w, box.y + (rx * sin + ry * cos) / frame.h];
  };
  const at = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const shown = mask ? maskAt(mask, progress).map((p) => toFrame(p[0], p[1])) : [];
  return (
    <svg
      viewBox="0 0 1 1" preserveAspectRatio="none" aria-label={mode === "dessin" ? "Zone de dessin du masque" : "Points du masque"}
      className="absolute touch-none cursor-crosshair" style={{ left: frame.left, top: frame.top, width: frame.w, height: frame.h }}
      onPointerDown={(e) => {
        if (mode !== "dessin") return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        setTrace([at(e)]);
      }}
      onPointerMove={(e) => {
        if (mode === "dessin" && drawing.current) setTrace((t) => [...t, at(e)]);
        else if (mode === "points" && handle.current !== null && mask) {
          const p = at(e);
          const raw = maskRaw(mask, progress, toLayer(p[0], p[1]));
          onPoints(mask.pts.map((x, i) => (i === handle.current ? raw : x)));
        }
      }}
      onPointerUp={() => {
        handle.current = null;
        if (!drawing.current) return;
        drawing.current = false;
        if (trace.length >= 6) onDrawn(simplifyPath(trace.map((p) => toLayer(p[0], p[1]))));
        setTrace([]);
      }}
      onPointerCancel={() => { drawing.current = false; handle.current = null; setTrace([]); }}
    >
      {shown.length ? <polygon points={shown.map((p) => p.join(",")).join(" ")} className="fill-gold/15 stroke-gold" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null}
      {trace.length > 1 ? <polyline points={trace.map((p) => p.join(",")).join(" ")} fill="none" className="stroke-primary" strokeWidth={3} vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null}
      {mode === "points" ? shown.map((p, i) => (
        <ellipse
          key={i} cx={p[0]} cy={p[1]} rx={9 / frame.w} ry={9 / frame.h} role="button" aria-label={`Point ${i + 1} du masque`} className="cursor-grab fill-gold stroke-background" strokeWidth={2} vectorEffect="non-scaling-stroke"
          onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId); handle.current = i; }}
        />
      )) : null}
    </svg>
  );
}

// ───────────────────────── Rythme ─────────────────────────

export function RhythmPanel({
  tracks, markers, bpm, busy, time, beat, cuts, onDetect, onToggle, onClear, onSnap, onBeat, onSeek,
}: {
  tracks: AudioTrack[]; markers: number[]; /** Tempo de la dernière analyse ; undefined = pas encore analysé, null = pas de rythme régulier. */ bpm: number | null | undefined;
  busy: boolean; time: number; beat: BeatFx | undefined; /** Nombre de coupes de la piste principale. */ cuts: number;
  onDetect: (trackId: string) => void; onToggle: () => void; onClear: () => void; onSnap: () => void; onBeat: (b: BeatFx | null, tag?: string) => void; onSeek: (t: number) => void;
}) {
  const here = markers.some((m) => Math.abs(m - time) <= 0.12);
  const prev = [...markers].reverse().find((m) => m < time - 0.05);
  const next = markers.find((m) => m > time + 0.05);
  return (
    <>
      <Group title="Détecter les battements">
        {tracks.length ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {tracks.map((t) => <Chip key={t.id} disabled={busy} label={`Analyser le son ${t.name}`} onClick={() => onDetect(t.id)}><span className="inline-block max-w-36 truncate align-bottom">Analyser « {t.name} »</span></Chip>)}
          </div>
        ) : <p className="text-sm text-muted-foreground">Ajoutez d'abord une musique dans « Audio » : PANU analysera son rythme sur ce téléphone.</p>}
        {busy ? <p role="status" className="text-xs text-muted-foreground">Analyse du son en cours…</p> : null}
        {bpm !== undefined && !busy ? (
          <p role="status" className="text-xs text-muted-foreground" data-testid="tempo">
            {bpm ? `Tempo détecté : ${bpm} battements par minute.` : "Aucun rythme régulier détecté : les repères sont posés sur les attaques les plus nettes du son."}
          </p>
        ) : null}
      </Group>
      <Group title={`Repères rythmiques (${markers.length})`}>
        <div className="flex flex-wrap gap-2">
          <Chip label="Repère précédent" disabled={prev === undefined} onClick={() => prev !== undefined && onSeek(prev)}><ChevronLeft className="inline size-4" /></Chip>
          <Chip active={here} label={here ? "Retirer le repère au curseur" : "Ajouter un repère au curseur"} onClick={onToggle}>{here ? "Retirer ce repère" : "Ajouter un repère ici"}</Chip>
          <Chip label="Repère suivant" disabled={next === undefined} onClick={() => next !== undefined && onSeek(next)}><ChevronRight className="inline size-4" /></Chip>
          {markers.length ? <Chip onClick={onClear}><Trash2 className="mr-1 inline size-4" />Tout effacer</Chip> : null}
        </div>
        <p className="text-xs text-muted-foreground">Les repères apparaissent en doré sur la règle de la timeline. Vous pouvez en ajouter ou en retirer à la main, à la position du curseur.</p>
      </Group>
      <Group title="Synchroniser le montage">
        <Chip disabled={!markers.length || cuts < 1} label="Caler les coupes sur les repères" onClick={onSnap}>Caler les coupes et transitions sur les repères</Chip>
        <p className="text-xs text-muted-foreground">Chaque séquence est raccourcie ou prolongée jusqu'au repère le plus proche : les changements de plan et leurs transitions tombent sur le rythme.</p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          <Chip active={!beat} label="Effet sur le rythme : aucun" onClick={() => onBeat(null)}>Aucun effet</Chip>
          {(Object.keys(BEAT_FX_LABELS) as BeatFxType[]).map((t) => <Chip key={t} active={beat?.type === t} disabled={!markers.length} label={`Effet sur le rythme : ${BEAT_FX_LABELS[t]}`} onClick={() => onBeat({ type: t, amount: beat?.amount ?? 0.7 })}>{BEAT_FX_LABELS[t]}</Chip>)}
        </div>
        {beat ? <Range label="Intensité" min={0.1} max={1} step={0.05} value={beat.amount} show={`${Math.round(beat.amount * 100)} %`} onChange={(v) => onBeat({ ...beat, amount: v }, "beat")} /> : null}
        <p className="text-xs text-muted-foreground">L'effet se déclenche à chaque repère sur la vidéo principale. Pour faire battre un texte, un sticker ou une superposition, choisissez la boucle « Sur le rythme » dans son outil.</p>
      </Group>
    </>
  );
}

// ───────────────────────── Pistes vidéo ─────────────────────────

export function VideoTracksPanel({
  tracks, lane, clipName, canLeave, canAdd, total, onMove, onPatch, onOrder, onDelete,
}: {
  tracks: VideoTrack[]; /** Piste de la séquence sélectionnée : 0 = principale. */ lane: number; clipName: string | null;
  /** Faux quand la séquence est la seule de la piste principale. */ canLeave: boolean; canAdd: boolean; total: number;
  onMove: (to: number) => void; onPatch: (id: string, fn: (t: VideoTrack) => VideoTrack, tag?: string) => void; onOrder: (id: string, dir: -1 | 1) => void; onDelete: (id: string) => void;
}) {
  return (
    <>
      <Group title="Déplacer la séquence sélectionnée">
        {clipName ? (
          <>
            <p className="truncate text-sm">« {clipName} » · {lane === 0 ? "piste principale" : tracks[lane - 1]?.name}</p>
            <div className="flex flex-wrap gap-2">
              {lane !== 0 ? <Chip label="Vers la piste principale" onClick={() => onMove(0)}>Vers la piste principale</Chip> : null}
              {tracks.map((t, i) => (lane === i + 1 ? null : <Chip key={t.id} disabled={!canLeave} label={`Vers ${t.name}`} onClick={() => onMove(i + 1)}>Vers {t.name}</Chip>))}
              <Chip disabled={!canLeave || !canAdd} label="Vers une nouvelle piste" onClick={() => onMove(tracks.length + 1)}><Plus className="mr-1 inline size-4" />Vers une nouvelle piste</Chip>
            </div>
            {!canLeave ? <p className="text-xs text-muted-foreground">La piste principale doit garder au moins une séquence : elle fixe la durée du montage.</p> : null}
          </>
        ) : null}
      </Group>
      {tracks.length ? tracks.map((t, i) => (
        <div key={t.id} className={cn("space-y-2 rounded-xl border p-3", lane === i + 1 ? "border-gold" : "border-border")}>
          <p className="text-sm font-semibold">{t.name} <span className="font-normal text-muted-foreground">· {t.clips.length} séquence{t.clips.length > 1 ? "s" : ""}</span></p>
          <div className="flex flex-wrap gap-2">
            <Chip active={!t.hidden} label={`${t.name} : visible`} onClick={() => onPatch(t.id, (x) => { const { hidden: _h, ...rest } = x; return x.hidden ? rest : { ...rest, hidden: true }; })}>{t.hidden ? <EyeOff className="mr-1 inline size-4" /> : <Eye className="mr-1 inline size-4" />}{t.hidden ? "Masquée" : "Visible"}</Chip>
            <Chip active={Boolean(t.muted)} label={`${t.name} : son coupé`} onClick={() => onPatch(t.id, (x) => { const { muted: _m, ...rest } = x; return x.muted ? rest : { ...rest, muted: true }; })}>{t.muted ? <VolumeX className="mr-1 inline size-4" /> : <Volume2 className="mr-1 inline size-4" />}{t.muted ? "Son coupé" : "Son actif"}</Chip>
            <Chip disabled={i >= tracks.length - 1} label={`${t.name} : devant`} onClick={() => onOrder(t.id, 1)}><ArrowUp className="mr-1 inline size-4" />Devant</Chip>
            <Chip disabled={i <= 0} label={`${t.name} : derrière`} onClick={() => onOrder(t.id, -1)}><ArrowDown className="mr-1 inline size-4" />Derrière</Chip>
            <Chip active={Boolean(t.box)} label={`${t.name} : cadre réduit`} onClick={() => onPatch(t.id, (x) => { const { box: _b, ...rest } = x; return x.box ? rest : { ...rest, box: { x: 0.7, y: 0.28, width: 0.45 } }; })}>{t.box ? "Cadre réduit" : "Plein cadre"}</Chip>
            <Chip label={`Supprimer ${t.name}`} onClick={() => onDelete(t.id)}><Trash2 className="mr-1 inline size-4" />Supprimer</Chip>
          </div>
          <Range label="Commence à" min={0} max={Math.max(0.5, total - 0.3)} step={0.1} value={Math.min(t.at, total)} show={`${t.at.toFixed(1)} s`} onChange={(v) => onPatch(t.id, (x) => ({ ...x, at: v }), "piste-at")} />
          <Range label="Opacité" min={0.05} max={1} step={0.05} value={t.opacity ?? 1} show={`${Math.round((t.opacity ?? 1) * 100)} %`} onChange={(v) => onPatch(t.id, (x) => ({ ...x, opacity: v }), "piste-op")} />
          {t.box ? (
            <>
              <Range label="Largeur" min={0.15} max={1} step={0.01} value={t.box.width} show={`${Math.round(t.box.width * 100)} %`} onChange={(v) => onPatch(t.id, (x) => (x.box ? { ...x, box: { ...x.box, width: v } } : x), "piste-box")} />
              <Range label="Position ↔" min={0} max={1} step={0.01} value={t.box.x} show={`${Math.round(t.box.x * 100)}`} onChange={(v) => onPatch(t.id, (x) => (x.box ? { ...x, box: { ...x.box, x: v } } : x), "piste-box")} />
              <Range label="Position ↕" min={0} max={1} step={0.01} value={t.box.y} show={`${Math.round(t.box.y * 100)}`} onChange={(v) => onPatch(t.id, (x) => (x.box ? { ...x, box: { ...x.box, y: v } } : x), "piste-box")} />
            </>
          ) : null}
        </div>
      )) : <p className="text-sm text-muted-foreground">Aucune piste supplémentaire. Sélectionnez une séquence sur la timeline puis « Vers une nouvelle piste » : elle se superpose alors à la piste principale, à la même position dans le temps.</p>}
      <p className="text-xs text-muted-foreground">Chaque piste se monte séparément : touchez une de ses séquences sur la timeline pour la couper, la ralentir, la filtrer ou la stabiliser. Trois pistes supplémentaires au plus. La piste principale fixe la durée du montage.</p>
    </>
  );
}
