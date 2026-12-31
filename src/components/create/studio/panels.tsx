import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Mic, Music2, Play, Plus, Scissors, Search, Square, Star, Trash2, Upload } from "lucide-react";

import {
  ANIM_LABELS, FONT_LABELS, LOOP_LABELS, NO_MOTION, TEXT_ONLY_ANIMS, trackEnd,
  type AudioTrack, type Cover, type ElementAnim, type LoopAnim, type MediaLayer, type Motion, type Overlay, type TextFont, type VoiceEffect,
} from "@/lib/editor-rules";
import { searchStickers, STICKER_GROUPS, TEXT_PRESETS, type TextPreset } from "@/lib/studio-library";
import { VOICE_EFFECT_LABELS } from "@/lib/video-editor-engine";
import { cn } from "@/lib/utils";

import type { Keyframe, SplitLayout } from "@/lib/effect-engine";
import { searchSfx, SFX_BY_ID, SFX_CATEGORIES, SFX_LIBRARY, SfxPreview, sfxSeconds, type SfxCategory } from "@/lib/sfx-library";

import { CompositionGroup, KeyframeEditor, SplitScreenGroup } from "./EffectPanels";
import { Chip, Range, ValuePoints } from "./ui";

/** Curseur de lecture transmis aux panneaux qui posent des images clés. */
export type Cursor = { time: number; onSeek: (t: number) => void };

/** Couleurs proposées pour les textes incrustés (contenu de la vidéo, pas thème de l'interface). */
const TEXT_COLORS = ["#ffffff", "#ffe14d", "#ff5fa8", "#5ad1ff", "#8dff7a", "#111111"];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </div>
  );
}

type Animated = { start: number; end: number; x: number; y: number; animIn?: ElementAnim; animOut?: ElementAnim; loop?: LoopAnim; motion?: Motion; animated?: boolean; keys?: Keyframe[] };

/** Durée à l'écran, animations d'entrée / sortie / boucle et image clé de fin d'un élément. */
function Timing({ item, total, text, cursor, onPatch }: { item: Animated; total: number; text?: boolean; cursor?: Cursor | undefined; onPatch: (patch: Partial<Animated>, tag?: string) => void }) {
  const anims = (Object.keys(ANIM_LABELS) as ElementAnim[]).filter((a) => text || !TEXT_ONLY_ANIMS.includes(a));
  const animIn = item.animIn ?? (item.animated ? "fondu" : "aucune");
  const animOut = item.animOut ?? (item.animated ? "fondu" : "aucune");
  const motion = item.motion ?? NO_MOTION;
  const move = (patch: Partial<Motion>) => onPatch({ motion: { ...motion, ...patch } }, "motion");
  return (
    <>
      <Group title="Durée à l'écran">
        <Range label="Apparaît à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(item.start, total)} show={`${item.start.toFixed(1)} s`} onChange={(v) => onPatch({ start: Math.min(v, item.end - 0.3) }, "time")} />
        <Range label="Disparaît à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(item.end, total)} show={`${item.end.toFixed(1)} s`} onChange={(v) => onPatch({ end: Math.max(v, item.start + 0.3) }, "time")} />
      </Group>
      <Group title="Animation d'entrée">
        <div className="flex gap-2 overflow-x-auto pb-1">{anims.map((a) => <Chip key={a} active={animIn === a} label={`Entrée : ${ANIM_LABELS[a]}`} onClick={() => onPatch({ animIn: a })}>{ANIM_LABELS[a]}</Chip>)}</div>
      </Group>
      <Group title="Animation de sortie">
        <div className="flex gap-2 overflow-x-auto pb-1">{anims.filter((a) => !TEXT_ONLY_ANIMS.includes(a)).map((a) => <Chip key={a} active={animOut === a} label={`Sortie : ${ANIM_LABELS[a]}`} onClick={() => onPatch({ animOut: a })}>{ANIM_LABELS[a]}</Chip>)}</div>
      </Group>
      <Group title="Animation en boucle">
        <div className="flex gap-2 overflow-x-auto pb-1">{(Object.keys(LOOP_LABELS) as LoopAnim[]).map((a) => <Chip key={a} active={(item.loop ?? "aucune") === a} label={`Boucle : ${LOOP_LABELS[a]}`} onClick={() => onPatch({ loop: a })}>{LOOP_LABELS[a]}</Chip>)}</div>
      </Group>
      <Group title="Image clé de fin (mouvement)">
        <Range label="Vers la droite" min={-0.8} max={0.8} step={0.02} value={motion.dx} show={`${Math.round(motion.dx * 100)} %`} onChange={(v) => move({ dx: v })} />
        <Range label="Vers le bas" min={-0.8} max={0.8} step={0.02} value={motion.dy} show={`${Math.round(motion.dy * 100)} %`} onChange={(v) => move({ dy: v })} />
        <Range label="Taille finale" min={0.3} max={2.5} step={0.05} value={motion.scale} show={`${motion.scale.toFixed(2)}×`} onChange={(v) => move({ scale: v })} />
        <Range label="Rotation finale" min={-360} max={360} step={5} value={motion.rot} show={`${motion.rot}°`} onChange={(v) => move({ rot: v })} />
        <p className="text-xs text-muted-foreground">L'élément part de sa position actuelle et atteint ces valeurs à la fin de sa durée. Lancez la lecture pour le voir.</p>
      </Group>
      {cursor ? <KeyframeEditor item={item} time={cursor.time} onSeek={cursor.onSeek} onKeys={(keys, tag) => onPatch({ keys }, tag)} /> : null}
    </>
  );
}

export function TextPanel({
  texts, current, total, cursor, extra, onPick, onAdd, onPatch, onClear, onDelete,
}: {
  extra?: ReactNode;
  /** Retire des réglages d'habillage : le texte retrouve son apparence d'origine pour ces réglages. */
  onClear?: (keys: (keyof Overlay)[]) => void;
  texts: Overlay[]; current: Overlay | null; total: number; cursor?: Cursor; onPick: (id: string) => void; onAdd: (preset: TextPreset) => void;
  onPatch: (patch: Partial<Overlay>, tag?: string) => void; onDelete: () => void;
}) {
  return (
    <>
      <Group title="Modèles de texte">
        <div className="grid grid-cols-3 gap-2">
          {TEXT_PRESETS.map((p) => (
            <button key={p.id} type="button" onClick={() => onAdd(p)} aria-label={`Ajouter : ${p.label}`}
              className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-background p-1.5 text-center">
              <span className="max-w-full truncate text-sm font-bold" style={{ color: p.style.color === "#111111" ? undefined : p.style.color }}>{p.sample}</span>
              <span className="text-[0.6875rem] text-muted-foreground">{p.label}</span>
            </button>
          ))}
        </div>
      </Group>
      {texts.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {texts.map((o) => <Chip key={o.id} active={o.id === current?.id} onClick={() => onPick(o.id)}><span className="inline-block max-w-28 truncate align-bottom">{o.content.split("\n")[0] || "Texte"}</span></Chip>)}
        </div>
      ) : null}
      {current ? (
        <>
          <textarea
            value={current.content} rows={2} maxLength={160} aria-label="Texte affiché"
            onChange={(e) => onPatch({ content: e.target.value }, "txt")}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Chip active={current.kind === "texte"} onClick={() => onPatch({ kind: "texte" })}>Titre</Chip>
            <Chip active={current.kind === "sous-titre"} onClick={() => onPatch({ kind: "sous-titre" })}>Sous-titre</Chip>
          </div>
          <Group title="Police">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {(Object.keys(FONT_LABELS) as TextFont[]).map((f) => <Chip key={f} active={(current.font ?? "moderne") === f} onClick={() => onPatch({ font: f })}>{FONT_LABELS[f]}</Chip>)}
            </div>
          </Group>
          <Group title="Style">
            <div className="flex items-center gap-2" role="group" aria-label="Couleur du texte">
              {TEXT_COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Couleur ${c}`} aria-pressed={current.color === c} onClick={() => onPatch({ color: c })}
                  className={cn("size-9 rounded-full border-2", current.color === c ? "border-primary" : "border-border")} style={{ backgroundColor: c }} />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Chip active={current.outline ?? current.kind === "texte"} onClick={() => onPatch({ outline: !(current.outline ?? current.kind === "texte") })}>Contour</Chip>
              <Chip active={Boolean(current.shadow)} onClick={() => onPatch({ shadow: !current.shadow })}>Ombre</Chip>
              <Chip active={current.background ?? current.kind !== "texte"} onClick={() => onPatch({ background: !(current.background ?? current.kind !== "texte") })}>Arrière-plan</Chip>
            </div>
            <Range label="Taille" min={20} max={200} step={2} value={current.size} show={`${Math.round(current.size)}`} onChange={(v) => onPatch({ size: v }, "size")} />
            <Range label="Rotation" min={-180} max={180} step={1} value={current.rotation ?? 0} show={`${current.rotation ?? 0}°`} onChange={(v) => onPatch({ rotation: v }, "rot")} />
          </Group>
          <Group title="Habillage">
            <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Dégradé du texte">
              <Chip active={!current.gradient?.to} label="Sans dégradé" onClick={() => onClear?.(["gradient"])}>Sans dégradé</Chip>
              {TEXT_COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Dégradé vers ${c}`} aria-pressed={current.gradient?.to === c} onClick={() => onPatch({ gradient: { to: c, angle: current.gradient?.angle ?? 90 } })}
                  className={cn("size-9 shrink-0 rounded-full border-2", current.gradient?.to === c ? "border-primary" : "border-border")} style={{ backgroundColor: c }} />
              ))}
            </div>
            {current.gradient?.to ? <Range label="Sens du dégradé" min={0} max={360} step={15} value={current.gradient.angle ?? 90} show={`${current.gradient.angle ?? 90}°`} onChange={(v) => onPatch({ gradient: { to: current.gradient!.to, angle: v } }, "grad")} /> : null}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Range label="Contour" min={0} max={1} step={0.05} value={current.strokeWidth ?? 0} show={current.strokeWidth === undefined ? "Auto" : `${Math.round(current.strokeWidth * 100)} %`} onChange={(v) => onPatch({ strokeWidth: v }, "stw")} />
              <input type="color" aria-label="Couleur du contour" value={current.strokeColor ?? "#000000"} onChange={(e) => onPatch({ strokeColor: e.target.value }, "stc")} className="size-8 rounded border-0 bg-transparent p-0" />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Range label="Flou d'ombre" min={0} max={1} step={0.05} value={current.shadowBlur ?? 0} show={current.shadowBlur === undefined ? "Auto" : `${Math.round(current.shadowBlur * 100)} %`} onChange={(v) => onPatch({ shadowBlur: v }, "shb")} />
              <input type="color" aria-label="Couleur de l'ombre" value={current.shadowColor ?? "#000000"} onChange={(e) => onPatch({ shadowColor: e.target.value }, "shc")} className="size-8 rounded border-0 bg-transparent p-0" />
            </div>
            <Range label="Ombre à droite" min={-1} max={1} step={0.05} value={current.shadowX ?? 0} show={`${Math.round((current.shadowX ?? 0) * 100)} %`} onChange={(v) => onPatch({ shadowX: v }, "shx")} />
            <Range label="Ombre en bas" min={-1} max={1} step={0.05} value={current.shadowY ?? 0} show={current.shadowY === undefined ? "Auto" : `${Math.round(current.shadowY * 100)} %`} onChange={(v) => onPatch({ shadowY: v }, "shy")} />
            <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Lueur néon">
              <Chip active={!current.glow} label="Sans lueur" onClick={() => onClear?.(["glow"])}>Sans lueur</Chip>
              {TEXT_COLORS.slice(0, 5).map((c) => (
                <button key={c} type="button" aria-label={`Lueur néon ${c}`} aria-pressed={current.glow === c} onClick={() => onPatch({ glow: c })}
                  className={cn("size-9 shrink-0 rounded-full border-2", current.glow === c ? "border-primary" : "border-border")} style={{ backgroundColor: c }} />
              ))}
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Range label="Relief" min={0} max={1} step={0.05} value={current.depth ?? 0} show={`${Math.round((current.depth ?? 0) * 100)} %`} onChange={(v) => onPatch({ depth: v }, "depth")} />
              <input type="color" aria-label="Couleur du relief" value={current.depthColor ?? "#000000"} onChange={(e) => onPatch({ depthColor: e.target.value }, "depc")} className="size-8 rounded border-0 bg-transparent p-0" />
            </div>
            <Range label="Espacement" min={-0.05} max={0.5} step={0.01} value={current.spacing ?? 0} show={`${Math.round((current.spacing ?? 0) * 100)} %`} onChange={(v) => onPatch({ spacing: v }, "spc")} />
            {(current.background ?? current.kind !== "texte") ? (
              <label className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
                Couleur de l'arrière-plan
                <input type="color" aria-label="Couleur de l'arrière-plan du texte" value={current.bgColor ?? "#000000"} onChange={(e) => onPatch({ bgColor: e.target.value }, "bgc")} className="size-8 rounded border-0 bg-transparent p-0" />
              </label>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Chip onClick={() => onClear?.(["gradient", "strokeColor", "strokeWidth", "shadowColor", "shadowBlur", "shadowX", "shadowY", "glow", "depth", "depthColor", "spacing", "bgColor"])}>Retirer l'habillage</Chip>
            </div>
            <p className="text-xs text-muted-foreground">Le relief est une épaisseur dessinée derrière les lettres, pas une vraie 3D.</p>
          </Group>
          <Timing item={current} total={total} text cursor={cursor} onPatch={onPatch} />
          {extra}
          <Chip onClick={onDelete}><Trash2 className="mr-1 inline size-4" />Supprimer ce texte</Chip>
          <p className="text-xs text-muted-foreground">Touchez le texte dans l'aperçu pour le déplacer ; tirez la poignée dorée pour l'agrandir.</p>
        </>
      ) : <p className="text-sm text-muted-foreground">Choisissez un modèle : le texte est placé à la position du curseur de lecture.</p>}
    </>
  );
}

export function StickerPanel({
  current, total, cursor, favorites, extra, onToggleFavorite, onAdd, onImport, onPatch, onDelete,
}: {
  extra?: ReactNode;
  current: Overlay | null; total: number; cursor?: Cursor; favorites: ReadonlySet<string>; onToggleFavorite: (char: string) => void; onAdd: (char: string) => void;
  onImport: () => void; onPatch: (patch: Partial<Overlay>, tag?: string) => void; onDelete: () => void;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const list = useMemo(() => searchStickers(query, group, favorites), [query, group, favorites]);
  return (
    <>
      <label className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-border bg-background px-3">
        <Search className="size-4 text-muted-foreground" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un sticker…" aria-label="Rechercher un sticker" className="min-h-10 min-w-0 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground" />
      </label>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <Chip active={group === null} onClick={() => setGroup(null)}>Tous</Chip>
        <Chip active={group === "favoris"} onClick={() => setGroup("favoris")}><Star className="mr-1 inline size-4" />Favoris</Chip>
        {STICKER_GROUPS.map((g) => <Chip key={g.id} active={group === g.id} onClick={() => setGroup(g.id)}>{g.label}</Chip>)}
      </div>
      {list.length ? (
        <div className="grid grid-cols-7 gap-1.5">
          {list.map((char) => (
            <button key={char} type="button" aria-label={`Ajouter le sticker ${char}`} onClick={() => onAdd(char)} className="flex aspect-square items-center justify-center rounded-lg bg-background text-2xl">{char}</button>
          ))}
        </div>
      ) : <p className="text-sm text-muted-foreground">{group === "favoris" ? "Aucun favori : sélectionnez un sticker du montage puis « Ajouter aux favoris »." : "Aucun sticker ne correspond."}</p>}
      <Chip onClick={onImport}><ImagePlus className="mr-1 inline size-4" />Sticker depuis ma galerie</Chip>
      {current ? (
        <>
          <Group title={`Sticker ${current.content}`}>
            <Chip active={favorites.has(`stk:${current.content}`)} onClick={() => onToggleFavorite(current.content)}><Star className="mr-1 inline size-4" />{favorites.has(`stk:${current.content}`) ? "Retirer des favoris" : "Ajouter aux favoris"}</Chip>
            <Range label="Taille" min={30} max={320} step={2} value={current.size} show={`${Math.round(current.size)}`} onChange={(v) => onPatch({ size: v }, "size")} />
            <Range label="Rotation" min={-180} max={180} step={1} value={current.rotation ?? 0} show={`${current.rotation ?? 0}°`} onChange={(v) => onPatch({ rotation: v }, "rot")} />
          </Group>
          <Timing item={current} total={total} cursor={cursor} onPatch={onPatch} />
          {extra}
          <Chip onClick={onDelete}><Trash2 className="mr-1 inline size-4" />Supprimer ce sticker</Chip>
        </>
      ) : null}
    </>
  );
}

export function LayerPanel({
  layers, current, total, canSplit, cursor, visible, extra, onChroma, onSplitScreen, onPick, onImport, onPatch, onOrder, onToMain, onSplit, onDelete,
}: {
  extra?: ReactNode;
  layers: MediaLayer[]; current: MediaLayer | null; total: number; canSplit: boolean; cursor: Cursor; visible: number;
  onChroma: (on: boolean) => void; onSplitScreen: (layout: SplitLayout) => void; onPick: (id: string) => void; onImport: () => void;
  onPatch: (patch: Partial<MediaLayer>, tag?: string) => void; onOrder: (dir: -1 | 1) => void; onToMain: () => void; onSplit: () => void; onDelete: () => void;
}) {
  const rank = current ? layers.findIndex((l) => l.id === current.id) : -1;
  return (
    <>
      <Chip onClick={onImport}><Upload className="mr-1 inline size-4" />Ajouter une photo ou une vidéo par-dessus</Chip>
      {layers.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {layers.map((l) => <Chip key={l.id} active={l.id === current?.id} onClick={() => onPick(l.id)}><span className="inline-block max-w-28 truncate align-bottom">{l.name}</span></Chip>)}
        </div>
      ) : <p className="text-sm text-muted-foreground">La superposition est placée à la position du curseur de lecture, au-dessus de la vidéo principale.</p>}
      {layers.length ? <SplitScreenGroup available={visible} onSplit={onSplitScreen} /> : null}
      {current ? (
        <>
          <Group title="Réglages">
            <Range label="Largeur" min={0.08} max={1.5} step={0.01} value={current.width} show={`${Math.round(current.width * 100)} %`} onChange={(v) => onPatch({ width: v }, "w")} />
            <Range label="Opacité" min={0.1} max={1} step={0.05} value={current.opacity} show={`${Math.round(current.opacity * 100)} %`} onChange={(v) => onPatch({ opacity: v }, "op")} />
            <Range label="Rotation" min={-180} max={180} step={1} value={current.rotation} show={`${current.rotation}°`} onChange={(v) => onPatch({ rotation: v }, "rot")} />
            {current.kind === "video" ? <Range label="Son" min={0} max={1} step={0.05} value={current.volume} show={`${Math.round(current.volume * 100)} %`} onChange={(v) => onPatch({ volume: v }, "vol")} /> : null}
            {current.kind === "video" ? <ValuePoints noun="de volume" keys={current.volumeKeys} at={cursor.time - current.start} span={current.end - current.start} value={current.volume} onKeys={(volumeKeys) => onPatch({ volumeKeys })} /> : null}
          </Group>
          <Group title="Ordre et piste">
            <div className="flex flex-wrap gap-2">
              <Chip disabled={rank >= layers.length - 1} onClick={() => onOrder(1)}><ArrowUp className="mr-1 inline size-4" />Devant</Chip>
              <Chip disabled={rank <= 0} onClick={() => onOrder(-1)}><ArrowDown className="mr-1 inline size-4" />Derrière</Chip>
              <Chip disabled={!canSplit} onClick={onSplit}><Scissors className="mr-1 inline size-4" />Scinder ici</Chip>
              <Chip onClick={onToMain}>Mettre sur la piste principale</Chip>
            </div>
          </Group>
          <CompositionGroup layer={current} time={cursor.time} onPatch={onPatch} onChroma={onChroma} />
          {extra}
          <Timing item={current} total={total} cursor={cursor} onPatch={onPatch} />
          <Chip onClick={onDelete}><Trash2 className="mr-1 inline size-4" />Supprimer cette superposition</Chip>
          <p className="text-xs text-muted-foreground">Touchez l'élément dans l'aperçu pour le déplacer ; tirez la poignée dorée pour le redimensionner.</p>
        </>
      ) : null}
    </>
  );
}

/** Sons de la bibliothèque PANU : fabriqués sur l'appareil, écoutés avant d'être posés comme un son normal du projet. */
function SfxGroup({ disabled, onAdd }: { disabled: boolean; onAdd: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<SfxCategory>("whoosh");
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const preview = useRef<SfxPreview | null>(null);
  useEffect(() => () => { void preview.current?.dispose(); }, []);
  const list = useMemo(() => searchSfx(query.trim() ? null : cat, query), [cat, query]);
  const listen = (id: string) => {
    preview.current ??= new SfxPreview();
    if (playing === id) { preview.current.stop(); setPlaying(null); return; }
    setPlaying(id);
    void preview.current.play(id, { onEnd: () => setPlaying((p) => (p === id ? null : p)) }).catch(() => setPlaying(null));
  };
  return (
    <Group title="Effets sonores PANU">
      <Chip active={open} onClick={() => { if (open) { preview.current?.stop(); setPlaying(null); } setOpen(!open); }}>{open ? "Fermer les effets sonores" : `Parcourir les ${SFX_LIBRARY.length} effets sonores`}</Chip>
      {open ? (
        <>
          <label className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-border bg-background px-3">
            <Search className="size-4 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un son" aria-label="Rechercher un effet sonore" className="min-h-10 min-w-0 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground" />
          </label>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {SFX_CATEGORIES.map((c) => <Chip key={c.id} active={!query.trim() && cat === c.id} label={`Sons : ${c.label}`} onClick={() => { setQuery(""); setCat(c.id); }}>{c.label}</Chip>)}
          </div>
          {list.length ? (
            <ul className="space-y-1.5">
              {list.map((s) => (
                <li key={s.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border bg-background p-1.5">
                  <button type="button" aria-label={playing === s.id ? `Arrêter ${s.label}` : `Écouter ${s.label}`} aria-pressed={playing === s.id} onClick={() => listen(s.id)} className="flex size-10 items-center justify-center rounded-full bg-muted">
                    {playing === s.id ? <Square className="size-4" fill="currentColor" /> : <Play className="size-4" />}
                  </button>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{s.label}</span><span className="block text-xs text-muted-foreground">{s.seconds.toFixed(1)} s</span></span>
                  <button type="button" disabled={disabled} aria-label={`Ajouter ${s.label} au montage`} onClick={() => { preview.current?.stop(); setPlaying(null); onAdd(s.id); }} className="min-h-10 rounded-full bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-40">Ajouter</button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Aucun son ne correspond à cette recherche.</p>}
          <p className="text-xs text-muted-foreground">Sons de synthèse fabriqués sur votre téléphone (pas des enregistrements réels). Le son est posé à la position du curseur.</p>
        </>
      ) : null}
    </Group>
  );
}

export function AudioPanel({
  tracks, current, total, advanced, recording, muteWhileRecording, canSplit, time, onAddSfx, onSfxSeconds, onLibrary,
  onPick, onImport, onPatch, onSplit, onDelete, onRecord, onStopRecord, onMuteWhileRecording,
}: {
  /** Position du curseur (points de volume) et ajout d'un son de la bibliothèque PANU. */
  time?: number; onAddSfx?: (id: string) => void;
  /** Refabrique l'effet sonore choisi à la durée voulue. */
  onSfxSeconds?: (seconds: number) => void;
  /** Ouvre la bibliothèque musicale PANU (sons publiés, favoris, sons personnels). */
  onLibrary?: () => void;
  tracks: AudioTrack[]; current: AudioTrack | null; total: number; advanced: boolean; recording: boolean; muteWhileRecording: boolean; canSplit: boolean;
  onPick: (id: string) => void; onImport: () => void; onPatch: (patch: Partial<AudioTrack>, tag?: string) => void; onSplit: () => void; onDelete: () => void;
  onRecord: () => void; onStopRecord: () => void; onMuteWhileRecording: (v: boolean) => void;
}) {
  const length = current ? trackEnd(current, total) - current.at : 0;
  const sfx = current?.sfx ? SFX_BY_ID.get(current.sfx) : undefined;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {onLibrary ? <Chip disabled={recording} onClick={onLibrary}><Music2 className="mr-1 inline size-4" />Ajouter un son</Chip> : null}
        <Chip disabled={recording} onClick={onImport}><Plus className="mr-1 inline size-4" />Importer un son de mon téléphone</Chip>
        {recording
          ? <Chip active onClick={onStopRecord}><Square className="mr-1 inline size-4" fill="currentColor" />Arrêter l'enregistrement</Chip>
          : <Chip onClick={onRecord}><Mic className="mr-1 inline size-4" />Enregistrer une voix off</Chip>}
      </div>
      <Chip active={muteWhileRecording} disabled={recording} onClick={() => onMuteWhileRecording(!muteWhileRecording)}>Couper le son du montage pendant la voix off</Chip>
      <p className="text-xs text-muted-foreground">
        {recording ? "Enregistrement en cours : parlez pendant que le montage défile." : "La voix off démarre à la position du curseur de lecture et s'arrête à la fin du montage ou quand vous l'arrêtez."}
      </p>
      {onAddSfx ? <SfxGroup disabled={recording} onAdd={onAddSfx} /> : null}
      {tracks.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {tracks.map((t) => <Chip key={t.id} active={t.id === current?.id} onClick={() => onPick(t.id)}>{t.kind === "voix" ? <Mic className="mr-1 inline size-4" /> : null}<span className="inline-block max-w-28 truncate align-bottom">{t.name}</span></Chip>)}
        </div>
      ) : null}
      {current ? (
        <div className="space-y-2 rounded-xl border border-border p-3">
          <p className="truncate text-sm font-semibold">{current.name}</p>
          <Range label="Volume" min={0} max={1} step={0.05} value={current.volume} show={`${Math.round(current.volume * 100)} %`} onChange={(v) => onPatch({ volume: v }, "vol")} />
          <Range label="Commence à" min={0} max={Math.max(0.5, total)} step={0.1} value={Math.min(current.at, total)} show={`${current.at.toFixed(1)} s`} onChange={(v) => onPatch({ at: v }, "at")} />
          <Range label="Fondu entrant" min={0} max={Math.min(5, length / 2)} step={0.1} value={current.fadeIn ?? 0} show={`${(current.fadeIn ?? 0).toFixed(1)} s`} onChange={(v) => onPatch({ fadeIn: v }, "fin")} />
          <Range label="Fondu sortant" min={0} max={Math.min(5, length / 2)} step={0.1} value={current.fadeOut ?? 0} show={`${(current.fadeOut ?? 0).toFixed(1)} s`} onChange={(v) => onPatch({ fadeOut: v }, "fout")} />
          <div className="flex flex-wrap gap-2">
            <Chip disabled={!canSplit} onClick={onSplit}><Scissors className="mr-1 inline size-4" />Scinder ici</Chip>
            <Chip onClick={() => onPatch({ kind: current.kind === "voix" ? "musique" : "voix" })}>{current.kind === "voix" ? "Passer sur la piste Audio" : "Passer sur la piste Voix off"}</Chip>
            <Chip onClick={onDelete}><Trash2 className="mr-1 inline size-4" />Retirer</Chip>
          </div>
          {time !== undefined ? <ValuePoints noun="de volume" keys={current.volumeKeys} at={time - current.at} span={length} value={current.volume} onKeys={(volumeKeys) => onPatch({ volumeKeys })} /> : null}
          {sfx && onSfxSeconds ? (
            <Range label="Durée du son" min={sfxSeconds(sfx, 0)} max={sfxSeconds(sfx, 999)} step={sfx.loop ? 0.5 : 0.05} value={current.duration ?? sfx.seconds}
              show={`${(current.duration ?? sfx.seconds).toFixed(sfx.loop ? 1 : 2)} s`} onChange={onSfxSeconds} />
          ) : null}
          {advanced ? (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {(Object.keys(VOICE_EFFECT_LABELS) as VoiceEffect[]).map((e) => <Chip key={e} active={current.effect === e} onClick={() => onPatch({ effect: e })}>{VOICE_EFFECT_LABELS[e]}</Chip>)}
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">Sur la timeline, faites glisser le son pour le déplacer et tirez ses bords dorés pour le raccourcir.</p>
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">PANU ne fournit pas encore de bibliothèque musicale sous licence : n'importez que des sons dont vous avez les droits.</p>
    </>
  );
}

export function CoverPanel({
  cover, preview, time, onUseFrame, onImport, onTitle, onClear,
}: {
  cover: Cover | null; preview: string | null; time: string; onUseFrame: () => void; onImport: () => void; onTitle: (title: string) => void; onClear: () => void;
}) {
  return (
    <>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <div className="flex h-36 w-24 items-center justify-center overflow-hidden rounded-xl border border-border bg-background">
          {cover && preview ? <img src={preview} alt="Aperçu de la couverture" className="size-full object-contain" /> : <span className="px-2 text-center text-[0.6875rem] text-muted-foreground">{cover ? "Préparation…" : "Aucune couverture choisie"}</span>}
        </div>
        <div className="min-w-0 space-y-2">
          <Chip onClick={onUseFrame}>Utiliser l'image à {time}</Chip>
          <Chip onClick={onImport}><ImagePlus className="mr-1 inline size-4" />Importer une photo</Chip>
          {cover ? <Chip onClick={onClear}><Trash2 className="mr-1 inline size-4" />Retirer la couverture</Chip> : null}
        </div>
      </div>
      {cover ? (
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">Titre sur la couverture (facultatif)</span>
          <input value={cover.title} maxLength={60} onChange={(e) => onTitle(e.target.value)} placeholder="Titre de la vidéo"
            className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden" />
        </label>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {cover ? "Cette image accompagnera la vidéo jusqu'à l'écran de publication et servira de miniature." : "Sans choix de votre part, la miniature sera la première image de la vidéo. Placez le curseur de lecture sur l'image voulue."}
      </p>
    </>
  );
}
