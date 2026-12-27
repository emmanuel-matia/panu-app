import type { ReactNode } from "react";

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
