import { Link } from "@tanstack/react-router";
import { Users } from "lucide-react";

import type { LiveSummary } from "@/lib/live.functions";

/** Carte d'un direct réel (miniature, créateur, titre, spectateurs). */
export function LiveCard({ live, compact = false }: { live: LiveSummary; compact?: boolean }) {
  const picture = live.coverUrl ?? live.hostAvatarUrl;
  return (
    <Link
      to="/live/$streamId"
      params={{ streamId: live.id }}
      className={`relative block overflow-hidden rounded-2xl bg-muted text-on-media ${compact ? "aspect-[3/4] w-36 shrink-0" : "aspect-[3/4]"}`}
    >
      {picture ? (
        <img src={picture} alt="" className={`absolute inset-0 h-full w-full object-cover ${live.coverUrl ? "" : "opacity-80"}`} loading="lazy" />
      ) : (
        <span className="absolute inset-0 bg-brand" />
      )}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-linear-to-t from-media-scrim to-transparent" />
      <span
        className={`absolute left-2 top-2 flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
          live.status === "live" ? "bg-live-red" : "bg-media-scrim"
        }`}
      >
        {live.status === "live" ? <span className="size-1.5 animate-pulse rounded-full bg-on-media" /> : null}
        {live.status === "live" ? "LIVE" : "EN PAUSE"}
      </span>
      <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-media-scrim px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm">
        <Users className="size-3" />
        {live.viewersCount}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 p-2">
        {live.hostAvatarUrl ? (
          <img src={live.hostAvatarUrl} alt="" className="size-7 shrink-0 rounded-full border border-on-media/60 object-cover" />
        ) : (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {live.hostDisplayName.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="min-w-0">
          {live.title ? <span className="block truncate text-sm font-semibold">{live.title}</span> : null}
          <span className="block truncate text-xs opacity-85">{live.hostDisplayName}</span>
        </span>
      </span>
    </Link>
  );
}
