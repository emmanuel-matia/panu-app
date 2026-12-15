import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search, UserCircle2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { matchesHubQuery } from "@/lib/communication-hub-rules";
import { signAvatars } from "@/lib/people.functions";
import { cn } from "@/lib/utils";

export type HubPerson = { id: string; username: string; displayName: string; avatarUrl: string | null; online?: boolean };
export type PickerAction = "message" | "audio" | "video";

export function HubAvatar({ url, online, className }: { url: string | null; online?: boolean | undefined; className?: string }) {
  return (
    <span className={cn("relative block size-12 shrink-0", className)}>
      <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-muted">
        {url ? <img src={url} alt="" loading="lazy" className="size-full object-cover" /> : <UserCircle2 className="size-7 text-muted-foreground" strokeWidth={1.5} />}
      </span>
      {online ? <span role="img" aria-label="En ligne" className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background bg-communication" /> : null}
    </span>
  );
}

/** Recherche réelle de membres PANU (mêmes règles que la page Personnes). */
export function useMemberSearch(query: string, selfId: string | undefined) {
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const timer = setTimeout(() => setDebounced(query.trim().replace(/^@/, "")), 300); return () => clearTimeout(timer); }, [query]);
  const sign = useServerFn(signAvatars);
  return useQuery({
    queryKey: ["hub-member-search", debounced],
    enabled: debounced.length >= 2,
    queryFn: async (): Promise<HubPerson[]> => {
      const { data, error } = await supabase.rpc("search_profiles", { _q: debounced });
      if (error) throw new Error("Recherche indisponible pour le moment.");
      const rows = (data ?? []).filter((row) => row.id !== selfId).slice(0, 30);
      const paths = rows.map((row) => row.avatar_url).filter((path): path is string => Boolean(path));
      const urls = paths.length ? await sign({ data: { paths } }).catch(() => ({}) as Record<string, string>) : {};
      return rows.map((row) => ({ id: row.id, username: row.username, displayName: row.display_name, avatarUrl: row.avatar_url ? (urls[row.avatar_url] ?? null) : null }));
    },
  });
}

const TITLES: Record<PickerAction, { title: string; hint: string }> = {
  message: { title: "Nouveau message", hint: "Choisissez un membre pour ouvrir la conversation." },
  audio: { title: "Nouvel appel audio", hint: "Choisissez un membre à appeler par Internet." },
  video: { title: "Nouvel appel vidéo", hint: "Choisissez un membre à appeler en vidéo par Internet." },
};

export function ContactPicker({ action, people, selfId, busy, onPick, onClose }: {
  action: PickerAction | null; people: HubPerson[]; selfId: string | undefined; busy: boolean;
  onPick: (person: HubPerson, action: PickerAction) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  useEffect(() => { if (!action) setQuery(""); }, [action]);
  const search = useMemberSearch(action ? query : "", selfId);
  const known = people.filter((person) => matchesHubQuery(query, person.displayName, person.username));
  const knownIds = new Set(known.map((person) => person.id));
  const others = (search.data ?? []).filter((person) => !knownIds.has(person.id));
  const copy = action ? TITLES[action] : TITLES.message;
  const row = (person: HubPerson) => (
    <li key={person.id}>
      <button type="button" disabled={busy} onClick={() => action && onPick(person, action)} className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted disabled:opacity-60">
        <HubAvatar url={person.avatarUrl} online={person.online} className="size-10" />
        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{person.displayName}</span><span className="block truncate text-xs text-muted-foreground">@{person.username}</span></span>
      </button>
    </li>
  );
  return (
    <Sheet open={Boolean(action)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[85dvh] w-full max-w-2xl flex-col rounded-t-3xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetHeader className="px-0 text-left"><SheetTitle>{copy.title}</SheetTitle><SheetDescription>{copy.hint}</SheetDescription></SheetHeader>
        <label className="flex h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou identifiant" aria-label="Rechercher un membre" className="min-w-0 flex-1 bg-transparent text-sm outline-hidden" />
          {search.isFetching ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" /> : null}
        </label>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
          {known.length ? <><p className="px-2 pt-2 text-xs font-semibold text-muted-foreground">Vos contacts</p><ul>{known.map(row)}</ul></> : null}
          {others.length ? <><p className="px-2 pt-3 text-xs font-semibold text-muted-foreground">Membres PANU</p><ul>{others.map(row)}</ul></> : null}
          {search.isError ? <p role="alert" className="px-2 py-4 text-sm text-destructive">Recherche indisponible pour le moment.</p> : null}
          {!known.length && !others.length && !search.isFetching && !search.isError ? <p className="px-2 py-6 text-center text-sm text-muted-foreground">{query.trim().length >= 2 ? "Aucun membre trouvé." : "Aucun contact pour l'instant. Tapez un nom ou un identifiant pour chercher un membre PANU."}</p> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
