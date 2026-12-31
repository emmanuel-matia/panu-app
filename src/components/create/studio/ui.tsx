import type { ReactNode } from "react";

import { upsertValueKey, type ValueKey } from "@/lib/effect-engine";
import { cn } from "@/lib/utils";

export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function Chip({ active, onClick, children, disabled, label }: { active?: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button" aria-pressed={Boolean(active)} disabled={disabled} onClick={onClick} {...(label ? { "aria-label": label } : {})}
      className={cn(
        "min-h-10 shrink-0 rounded-full px-3.5 text-sm font-semibold transition-colors disabled:opacity-40",
        active ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** Points de réglage dans le temps (volume, intensité) : la valeur du curseur de réglage est posée à la position de lecture,
 * et le moteur passe d'un point au suivant. `at` = secondes depuis le début de l'élément, `span` = sa durée. */
export function ValuePoints({ noun, keys, at, span, value, onKeys }: { noun: string; keys: readonly ValueKey[] | undefined; at: number; span: number; value: number; onKeys: (keys: ValueKey[]) => void }) {
  const n = keys?.length ?? 0;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Chip disabled={at < 0 || at > span} label={`Poser un point ${noun} ici`} onClick={() => onKeys(upsertValueKey(keys, Math.max(0, at), value))}>Point {noun} ici</Chip>
      {n ? <Chip label={`Retirer les points ${noun}`} onClick={() => onKeys([])}>Retirer {n > 1 ? `les ${n} points` : "le point"}</Chip> : null}
      <span className="text-xs text-muted-foreground">{n ? `${n} point${n > 1 ? "s" : ""} : la valeur évolue de l'un à l'autre.` : "Réglez la valeur, placez le curseur de lecture, posez un point ; recommencez plus loin."}</span>
    </div>
  );
}

export function Range({
  label, value, min, max, step, onChange, show,
}: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show: string }) {
  return (
    <label className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_3.75rem] items-center gap-2 text-sm">
      <span className="truncate text-muted-foreground">{label}</span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-full accent-primary"
      />
      <span className="text-right text-xs tabular-nums text-foreground">{show}</span>
    </label>
  );
}
