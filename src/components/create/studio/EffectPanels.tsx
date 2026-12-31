import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Diamond, Lock, LockOpen, Play, Trash2, Upload } from "lucide-react";

import {
  BLEND_LABELS, CHROMA_COLORS, DEFAULT_CHROMA, detectKeyColor, EASE_LABELS, keyframePose, pickKeyColor, keyIndexAt, MASK_LABELS, MAX_KEYS, removeKey, SPLIT_LABELS, upsertKey,
  type Blend, type Ease, type Keyframe, type MaskShape, type SplitLayout,
} from "@/lib/effect-engine";
import type { MediaLayer } from "@/lib/editor-rules";
import type { TemplateSlot } from "@/lib/montage-template";

import { Chip, Range } from "./ui";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </div>
  );
}

/** Images clés d'un calque, d'un texte ou d'un sticker : position, taille, rotation, opacité et courbe, à l'instant du curseur. */
export function KeyframeEditor({
  item, time, onKeys, onSeek,
}: {
  item: { start: number; end: number; x: number; y: number; keys?: Keyframe[] }; time: number;
  onKeys: (keys: Keyframe[], tag?: string) => void; onSeek: (t: number) => void;
}) {
  const keys = item.keys ?? [];
  const at = time - item.start;
  const inside = time >= item.start && time <= item.end;
  const i = inside ? keyIndexAt(keys, at) : -1;
  const key = i >= 0 ? keys[i]! : null;
  const set = (patch: Partial<Omit<Keyframe, "at">>, tag: string) => onKeys(upsertKey(keys, at, patch, item), tag);
  return (
    <Group title={`Images clés${keys.length ? ` (${keys.length})` : ""}`}>
      {keys.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Images clés de l'élément">
          {keys.map((k, n) => (
            <Chip key={`${k.at}-${n}`} active={n === i} label={`Image clé à ${k.at.toFixed(1)} s`} onClick={() => onSeek(Math.min(item.end, Math.max(item.start, item.start + k.at)))}>
              <Diamond className="mr-1 inline size-3.5" />{k.at.toFixed(1)} s
            </Chip>
          ))}
        </div>
      ) : null}
      {key ? (
        <>
          <Range label="Position X" min={-0.3} max={1.3} step={0.01} value={key.x} show={`${Math.round(key.x * 100)} %`} onChange={(v) => set({ x: v }, "kx")} />
          <Range label="Position Y" min={-0.3} max={1.3} step={0.01} value={key.y} show={`${Math.round(key.y * 100)} %`} onChange={(v) => set({ y: v }, "ky")} />
          <Range label="Taille" min={0.1} max={4} step={0.05} value={key.scale} show={`${key.scale.toFixed(2)}×`} onChange={(v) => set({ scale: v }, "ks")} />
          <Range label="Rotation" min={-720} max={720} step={5} value={key.rot} show={`${key.rot}°`} onChange={(v) => set({ rot: v }, "kr")} />
          <Range label="Opacité" min={0} max={1} step={0.05} value={key.opacity} show={`${Math.round(key.opacity * 100)} %`} onChange={(v) => set({ opacity: v }, "ko")} />
          {i > 0 ? (
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Courbe du mouvement">
              {(Object.keys(EASE_LABELS) as Ease[]).map((e) => <Chip key={e} active={key.ease === e} label={`Courbe : ${EASE_LABELS[e]}`} onClick={() => set({ ease: e }, "ke")}>{EASE_LABELS[e]}</Chip>)}
            </div>
          ) : null}
          <Chip onClick={() => onKeys(removeKey(keys, at))}><Trash2 className="mr-1 inline size-4" />Supprimer cette image clé</Chip>
        </>
      ) : (
        <Chip disabled={!inside || keys.length >= MAX_KEYS} onClick={() => onKeys(upsertKey(keys, at, keyframePose(keys, at) ?? {}, item))}>
          <Diamond className="mr-1 inline size-4" />Ajouter une image clé ici
        </Chip>
      )}
      {keys.length > 1 ? <Chip onClick={() => onKeys([])}>Retirer toutes les images clés</Chip> : null}
      <p className="text-xs text-muted-foreground">
        {inside
          ? "Placez le curseur de lecture, ajoutez une image clé, puis déplacez l'élément dans l'aperçu ou réglez ses valeurs. PANU anime le trajet entre deux images clés."
          : "Placez le curseur de lecture sur l'élément pour lui ajouter une image clé."}
      </p>
    </Group>
  );
}

/** Pipette et détection du fond vert : l'image de la superposition à la position de lecture, lue sur l'appareil. */
function ChromaPicker({ layer, time, onColor }: { layer: MediaLayer; time: number; onColor: (color: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const at = layer.kind === "video" ? Math.round(Math.max(0, Math.min(layer.duration - 0.05, layer.inPoint + Math.max(0, time - layer.start))) * 2) / 2 : 0;
  useEffect(() => {
    let on = true;
    setReady(false);
    const draw = (el: CanvasImageSource, w: number, h: number) => {
      const c = ref.current;
      if (!on || !c || !w || !h) return;
      const k = Math.min(1, 240 / Math.max(w, h));
      c.width = Math.max(2, Math.round(w * k));
      c.height = Math.max(2, Math.round(h * k));
      c.getContext("2d", { willReadFrequently: true })?.drawImage(el, 0, 0, c.width, c.height);
      setReady(true);
    };
    if (layer.kind === "photo") {
      const img = new Image();
      img.onload = () => draw(img, img.naturalWidth, img.naturalHeight);
      img.src = layer.src;
      return () => { on = false; };
    }
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onloadeddata = () => { v.onseeked = () => draw(v, v.videoWidth, v.videoHeight); v.currentTime = Math.max(0.01, at); };
    v.src = layer.src;
    return () => { on = false; v.removeAttribute("src"); v.load(); };
  }, [layer.src, layer.kind, at]);
  const pixels = () => {
    const c = ref.current;
    const cx = ready && c ? c.getContext("2d", { willReadFrequently: true }) : null;
    return c && cx ? { data: cx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height } : null;
  };
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3">
      <canvas ref={ref} role="button" tabIndex={0} aria-label="Pipette : touchez la couleur à retirer" className="w-full cursor-crosshair rounded-lg border border-border bg-muted"
        onClick={(e) => {
          const p = pixels();
          if (!p) return;
          const box = e.currentTarget.getBoundingClientRect();
          setNote(null);
          onColor(pickKeyColor(p.data, p.w, p.h, (e.clientX - box.left) / Math.max(1, box.width), (e.clientY - box.top) / Math.max(1, box.height)));
        }} />
      <div className="min-w-0 space-y-2">
        <Chip disabled={!ready} onClick={() => {
          const p = pixels();
          const found = p ? detectKeyColor(p.data, p.w, p.h) : null;
          setNote(found ? null : "Aucun fond uni vert ou bleu reconnu sur le pourtour : touchez la couleur dans l'image.");
          if (found) onColor(found);
        }}>Détecter la couleur du fond</Chip>
        <p className="text-xs text-muted-foreground" role={note ? "status" : undefined}>{note ?? "Pipette : touchez dans l'image la couleur à retirer."}</p>
      </div>
    </div>
  );
}

/** Composition d'un calque : fusion, masque, fond vert, flou et lueur. */
export function CompositionGroup({
  layer, time, onPatch, onChroma,
}: { layer: MediaLayer; time?: number; onPatch: (patch: Partial<MediaLayer>, tag?: string) => void; onChroma: (on: boolean) => void }) {
  const chroma = layer.chroma;
  return (
    <>
      <Group title="Mode de fusion">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(Object.keys(BLEND_LABELS) as Blend[]).map((b) => <Chip key={b} active={(layer.blend ?? "normal") === b} label={`Fusion : ${BLEND_LABELS[b]}`} onClick={() => onPatch({ blend: b })}>{BLEND_LABELS[b]}</Chip>)}
        </div>
      </Group>
      <Group title="Masque">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(Object.keys(MASK_LABELS) as MaskShape[]).map((m) => <Chip key={m} active={(layer.mask ?? "aucun") === m} label={`Masque : ${MASK_LABELS[m]}`} onClick={() => onPatch({ mask: m })}>{MASK_LABELS[m]}</Chip>)}
        </div>
        <p className="text-xs text-muted-foreground">Le masque suit le calque : animez-le avec les images clés.</p>
      </Group>
      <Group title="Fond vert (incrustation)">
        <Chip active={Boolean(chroma)} label="Fond vert" onClick={() => onChroma(!chroma)}>{chroma ? "Fond retiré" : "Retirer le fond de couleur"}</Chip>
        {chroma ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {CHROMA_COLORS.map((c) => <Chip key={c.color} active={chroma.color === c.color} label={`Couleur à retirer : ${c.label}`} onClick={() => onPatch({ chroma: { ...chroma, color: c.color } })}>{c.label}</Chip>)}
              <label className="flex min-h-10 items-center gap-2 rounded-full bg-muted px-3 text-sm font-semibold">
                Autre
                <input type="color" aria-label="Autre couleur à retirer" value={chroma.color} onChange={(e) => onPatch({ chroma: { ...chroma, color: e.target.value } }, "ckc")} className="size-7 rounded border-0 bg-transparent p-0" />
              </label>
            </div>
            {time !== undefined ? <ChromaPicker layer={layer} time={time} onColor={(color) => onPatch({ chroma: { ...chroma, color } })} /> : null}
            <Range label="Tolérance" min={0.05} max={0.6} step={0.01} value={chroma.tolerance} show={`${Math.round(chroma.tolerance * 100)} %`} onChange={(v) => onPatch({ chroma: { ...chroma, tolerance: v } }, "ckt")} />
            <Range label="Bords doux" min={0} max={0.4} step={0.01} value={chroma.softness} show={`${Math.round(chroma.softness * 100)} %`} onChange={(v) => onPatch({ chroma: { ...chroma, softness: v } }, "cks")} />
            <Range label="Reflets de couleur" min={0} max={1} step={0.05} value={chroma.spill ?? 0} show={`${Math.round((chroma.spill ?? 0) * 100)} %`} onChange={(v) => onPatch({ chroma: { ...chroma, spill: v } }, "cksp")} />
            <Range label="Rogner le contour" min={0} max={1} step={0.05} value={chroma.edge ?? 0} show={`${Math.round((chroma.edge ?? 0) * 100)} %`} onChange={(v) => onPatch({ chroma: { ...chroma, edge: v } }, "cke")} />
          </>
        ) : <p className="text-xs text-muted-foreground">Pour une photo ou une vidéo filmée devant un fond uni (vert, bleu…) : le fond disparaît et laisse voir la vidéo principale.</p>}
      </Group>
      <Group title="Flou et lueur">
        <Range label="Flou" min={0} max={1} step={0.05} value={layer.blur ?? 0} show={`${Math.round((layer.blur ?? 0) * 100)} %`} onChange={(v) => onPatch({ blur: v }, "blur")} />
        {(layer.mask ?? "aucun") === "aucun" ? <Range label="Lueur" min={0} max={1} step={0.05} value={layer.glow ?? 0} show={`${Math.round((layer.glow ?? 0) * 100)} %`} onChange={(v) => onPatch({ glow: v }, "glow")} /> : null}
      </Group>
    </>
  );
}

/** Écran partagé : range les superpositions visibles au curseur dans des cases. */
export function SplitScreenGroup({ available, onSplit }: { available: number; onSplit: (layout: SplitLayout) => void }) {
  return (
    <Group title="Écran partagé">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(SPLIT_LABELS) as SplitLayout[]).map((l) => (
          <Chip key={l} disabled={available < SPLIT_LABELS[l].count} label={`Écran partagé : ${SPLIT_LABELS[l].label}`} onClick={() => onSplit(l)}>{SPLIT_LABELS[l].label}</Chip>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {available < 2 ? "Ajoutez au moins deux superpositions visibles au même moment pour partager l'écran." : `${available} superpositions visibles ici : elles remplissent les cases sans être déformées.`}
      </p>
    </Group>
  );
}

/** Outil « Modèle » : choisit les médias remplaçables et enregistre le projet comme modèle réutilisable. */
export function TemplatePanel({
  title, slots, fixed, thumbs, state, onTitle, onKeep, onSave,
}: {
  title: string; slots: TemplateSlot[]; fixed: { src: string; name: string }[]; thumbs: Record<string, string>; state: "idle" | "saving" | "saved" | "error";
  onTitle: (t: string) => void; onKeep: (src: string, keep: boolean) => void; onSave: () => void;
}) {
  const row = "grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-muted/60 p-2";
  const thumb = (src: string) => (thumbs[src] ? <img src={thumbs[src]} alt="" className="size-12 rounded-lg object-cover" /> : <span className="size-12 rounded-lg bg-muted" />);
  return (
    <>
      <p className="text-sm text-muted-foreground">Un modèle garde tout le montage : pistes, calques, images clés, effets, transitions, sons et durées. Seuls les médias remplaçables changent.</p>
      <label className="block text-sm">
        <span className="mb-1 block text-muted-foreground">Nom du modèle</span>
        <input value={title} maxLength={100} onChange={(e) => onTitle(e.target.value)} placeholder="Mon modèle" className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base" />
      </label>
      <Group title={`Médias à remplacer (${slots.length})`}>
        {slots.map((s) => (
          <div key={s.src} className={row}>
            {thumb(s.src)}
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{s.label}</span><span className="block text-xs text-muted-foreground">{s.kind === "photo" ? "Photo" : "Vidéo"} · {s.seconds.toFixed(1)} s</span></span>
            <Chip label={`Garder ${s.label} dans le modèle`} onClick={() => onKeep(s.src, true)}><LockOpen className="mr-1 inline size-4" />Remplaçable</Chip>
          </div>
        ))}
        {!slots.length ? <p className="text-xs text-muted-foreground">Aucun média remplaçable : le modèle sera rejoué tel quel.</p> : null}
      </Group>
      {fixed.length ? (
        <Group title={`Médias fixes (${fixed.length})`}>
          {fixed.map((f) => (
            <div key={f.src} className={row}>
              {thumb(f.src)}
              <span className="min-w-0 truncate text-sm font-semibold">{f.name}</span>
              <Chip active label={`Rendre ${f.name} remplaçable`} onClick={() => onKeep(f.src, false)}><Lock className="mr-1 inline size-4" />Fixe</Chip>
            </div>
          ))}
        </Group>
      ) : null}
      <button type="button" disabled={state === "saving"} onClick={onSave} className="min-h-12 w-full rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60">
        {state === "saving" ? "Enregistrement…" : "Enregistrer comme modèle"}
      </button>
      <p role="status" className="text-xs text-muted-foreground">
        {state === "saved" ? "Modèle enregistré sur cet appareil. Retrouvez-le dans « Mes modèles » en ouvrant un nouveau montage." : state === "error" ? "Enregistrement impossible : espace insuffisant sur l'appareil." : "Le modèle est enregistré sur cet appareil, avec vos médias."}
      </p>
    </>
  );
}

/** Écran « Utiliser ce modèle » : le membre remplace les médias par les siens avant d'ouvrir le Studio. */
export function TemplateStart({
  title, slots, thumbs, chosen, busy, error, onPick, onOpen, onBack,
}: {
  title: string; slots: TemplateSlot[]; thumbs: Record<string, string>; chosen: Record<string, string>; busy: boolean; error: string | null;
  onPick: (slot: TemplateSlot, file: File) => void; onOpen: () => void; onBack: () => void;
}) {
  const done = slots.filter((s) => chosen[s.src]).length;
  return (
    <div className="welcome-night min-h-dvh bg-background text-foreground">
      <div className="mx-auto w-full max-w-xl space-y-5 px-4 py-4">
        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <button type="button" aria-label="Retour" onClick={onBack} className="flex size-11 items-center justify-center rounded-full bg-muted"><ArrowLeft className="size-5" /></button>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-extrabold">Utiliser ce <span className="text-brand">modèle</span></h1>
            <p className="truncate text-sm text-muted-foreground">{title || "Modèle sans titre"}</p>
          </div>
        </header>
        <p className="text-sm text-muted-foreground">Remplacez les médias par les vôtres : les animations, effets, transitions et sons du modèle sont conservés. Vous pourrez encore tout modifier dans le Studio.</p>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <ul className="space-y-2">
          {slots.map((s) => (
            <li key={s.src} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-card p-2">
              {thumbs[s.src] ? <img src={thumbs[s.src]} alt="" className="size-16 rounded-xl object-cover" /> : <span className="size-16 rounded-xl bg-muted" />}
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{s.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{chosen[s.src] ? `Remplacé par ${chosen[s.src]}` : `${s.kind === "photo" ? "Photo" : "Vidéo"} du modèle · ${s.seconds.toFixed(1)} s`}</span>
              </span>
              <label className="flex min-h-11 cursor-pointer items-center gap-1 rounded-full bg-muted px-3 text-sm font-semibold">
                <Upload className="size-4" /> {chosen[s.src] ? "Changer" : "Remplacer"}
                <input type="file" accept="image/*,video/*" hidden aria-label={`Remplacer ${s.label}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(s, f); }} />
              </label>
            </li>
          ))}
        </ul>
        {!slots.length ? <p className="text-sm text-muted-foreground">Ce modèle n'a aucun média à remplacer.</p> : null}
        <button type="button" disabled={busy} onClick={onOpen} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground disabled:opacity-60">
          <Play className="size-5" /> {busy ? "Lecture du média…" : "Ouvrir dans le Studio"}
        </button>
        <p className="text-xs text-muted-foreground">{done} média{done > 1 ? "s" : ""} remplacé{done > 1 ? "s" : ""} sur {slots.length}. Les emplacements non remplacés gardent le média du modèle.</p>
      </div>
    </div>
  );
}
