import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, HelpCircle, Info, Loader2, Megaphone, MessageSquarePlus, MessageSquareText, MoreVertical, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Settings, ShieldCheck, UserPlus, Users, Video, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/hooks/useAuth";
import { HUB_TABS, HUB_TAB_LABELS, callSummary, conversationPreview, listTime, matchesHubQuery, sortByActivity, type HubMode, type HubTab } from "@/lib/communication-hub-rules";
import { listCalls, openConversation, startCall } from "@/lib/communication.functions";
import { listDirectConversations, listMessageContacts } from "@/lib/messages.functions";
import { cn } from "@/lib/utils";

import { ContactPicker, HubAvatar, useMemberSearch, type HubPerson, type PickerAction } from "./ContactPicker";
import { PhoneContacts } from "./PhoneContacts";
import { PushEnableButton } from "./PushControls";

type Notice = "groupes" | "chaines" | "apropos";
const NOTICES: Record<Notice, { title: string; body: string }> = {
  groupes: { title: "Groupes", body: "Les groupes PANU (nom, image, membres, discussion commune) ne sont pas encore ouverts. Ils font partie de la prochaine étape de l'espace Communication ; aucune conversation de groupe n'est simulée en attendant." },
  chaines: { title: "Mes chaînes", body: "Les chaînes ne sont pas encore ouvertes sur PANU. Rien n'est affiché ici tant qu'elles n'existent pas réellement." },
  apropos: { title: "À propos de PANU Communication", body: "PANU Communication réunit vos conversations privées, vos messages vocaux et vos appels audio et vidéo. Les appels passent uniquement par Internet, jamais par le réseau téléphonique. Vos conversations ne sont visibles que par vous et votre correspondant. Service édité par ETS GREEN MATIA — panu.site." },
};
const MODE_ACTION: Partial<Record<HubMode, PickerAction>> = { audio: "audio", video: "video", voice: "message" };

export function CommunicationHub({ tab, mode }: { tab: HubTab; mode: HubMode | undefined }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fetchContacts = useServerFn(listMessageContacts), fetchConversations = useServerFn(listDirectConversations), fetchCalls = useServerFn(listCalls);
  const call = useServerFn(startCall), open = useServerFn(openConversation);
  const contacts = useQuery({ queryKey: ["message-contacts", user?.id], queryFn: () => fetchContacts() });
  const conversations = useQuery({ queryKey: ["direct-conversations", user?.id], queryFn: () => fetchConversations(), refetchInterval: 30_000 });
  const calls = useQuery({ queryKey: ["private-calls", user?.id], queryFn: () => fetchCalls() });
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [actions, setActions] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const members = useMemberSearch(searching ? query : "", user?.id);

  const go = (next: { onglet?: HubTab; mode?: HubMode }) => void navigate({ to: "/communication", search: next, replace: true });
  const keepTab = tab === "tous" ? {} : { onglet: tab };
  const picker = mode ? (MODE_ACTION[mode] ?? null) : null;
  const pick = (action: PickerAction) => { setActions(false); go({ ...keepTab, mode: action === "message" ? "voice" : action }); };

  async function contact(person: { id: string }, action: PickerAction) {
    if (busy) return;
    setBusy(true);
    try {
      if (action === "message") {
        const conversation = await open({ data: { recipient: person.id } });
        await queryClient.invalidateQueries({ queryKey: ["direct-conversations"] });
        await navigate({ to: "/messages", search: { conversation } });
      } else {
        await call({ data: { recipient: person.id, kind: action } });
        await queryClient.invalidateQueries({ queryKey: ["private-calls"] });
        if (mode) go(keepTab);
      }
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : "Action impossible"); }
    finally { setBusy(false); }
  }

  const sorted = sortByActivity(conversations.data ?? []).filter((item) => matchesHubQuery(query, item.displayName, item.username, item.lastBody));
  const callRows = (calls.data ?? []).filter((item) => matchesHubQuery(query, item.name));
  const people: HubPerson[] = [...new Map<string, HubPerson>([
    ...(contacts.data ?? []).map((person): [string, HubPerson] => [person.id, { id: person.id, username: person.username, displayName: person.displayName, avatarUrl: person.avatarUrl }]),
    ...(conversations.data ?? []).map((person): [string, HubPerson] => [person.id, { id: person.id, username: person.username, displayName: person.displayName, avatarUrl: person.avatarUrl, online: person.online }]),
  ]).values()];
  const knownIds = new Set((conversations.data ?? []).map((item) => item.id));
  const found = (members.data ?? []).filter((person) => !knownIds.has(person.id));
  const now = Date.now();
  const shortcuts = [
    { label: "Nouveau message", Icon: MessageSquareText, run: () => pick("message") },
    { label: "Appel audio", Icon: Phone, run: () => pick("audio") },
    { label: "Appel vidéo", Icon: Video, run: () => pick("video") },
    { label: "Nouveau groupe", Icon: Users, run: () => setNotice("groupes") },
  ];
  const sheetActions = [
    { label: "Nouveau message", hint: "Chercher un membre et lui écrire", Icon: MessageSquareText, run: () => pick("message") },
    { label: "Nouveau groupe", hint: "Nom, image et membres", Icon: Users, run: () => { setActions(false); setNotice("groupes"); } },
    { label: "Nouvel appel audio", hint: "Choisir un contact à appeler", Icon: Phone, run: () => pick("audio") },
    { label: "Nouvel appel vidéo", hint: "Choisir un contact à appeler en vidéo", Icon: Video, run: () => pick("video") },
    { label: "Nouveau contact", hint: "Répertoire du téléphone et membres PANU", Icon: UserPlus, run: () => { setActions(false); go({ mode: "contacts" }); } },
  ];

  const conversationList = (
    <ul>
      {sorted.map((item) => (
        <li key={item.conversationId} className="border-b border-border/70 last:border-b-0">
          <Link to="/messages" search={{ conversation: item.conversationId }} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-1 py-3 hover:bg-muted/60">
            <HubAvatar url={item.avatarUrl} online={item.online} />
            <span className="min-w-0">
              <span className="flex min-w-0 items-baseline gap-1.5"><span className="truncate text-[0.9375rem] font-semibold text-foreground">{item.displayName}</span><span className="shrink-0 truncate text-xs text-muted-foreground">@{item.username}</span></span>
              <span className={cn("block truncate text-sm", item.unreadCount ? "font-medium text-foreground" : "text-muted-foreground")}>{conversationPreview(item, user?.id)}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className={cn("text-xs", item.unreadCount ? "font-semibold text-electric" : "text-muted-foreground")}>{listTime(item.lastAt, now)}</span>
              {item.unreadCount ? <span aria-label={`${item.unreadCount} non lus`} className="flex h-5 min-w-5 items-center justify-center rounded-full bg-electric px-1.5 text-[0.6875rem] font-bold text-electric-foreground">{item.unreadCount > 99 ? "99+" : item.unreadCount}</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
  const callList = (rows: typeof callRows) => (
    <ul>
      {rows.map((item) => {
        const summary = callSummary(item, user?.id);
        const Direction = summary.missed ? PhoneMissed : summary.outgoing ? PhoneOutgoing : PhoneIncoming;
        const other = item.caller_id === user?.id ? item.callee_id : item.caller_id;
        return (
          <li key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 px-1 py-3 last:border-b-0">
            <HubAvatar url={item.avatar} />
            <span className="min-w-0">
              <span className={cn("block truncate text-[0.9375rem] font-semibold", summary.missed ? "text-destructive" : "text-foreground")}>{item.name}</span>
              <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"><Direction className={cn("size-3.5 shrink-0", summary.missed && "text-destructive")} /><span className="truncate">{summary.label} · {listTime(item.created_at, now)}</span></span>
            </span>
            <button type="button" disabled={busy} aria-label={`Rappeler ${item.name}`} onClick={() => void contact({ id: other }, item.kind === "video" ? "video" : "audio")} className="flex size-10 items-center justify-center rounded-full bg-electric/10 text-electric disabled:opacity-50">{item.kind === "video" ? <Video className="size-5" /> : <Phone className="size-5" />}</button>
          </li>
        );
      })}
    </ul>
  );
  const empty = (title: string, hint: string, cta?: { label: string; run: () => void }) => (
    <div className="px-4 py-10 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">{hint}</p>
      {cta ? <button type="button" onClick={cta.run} className="mt-4 rounded-full bg-electric px-4 py-2 text-sm font-semibold text-electric-foreground">{cta.label}</button> : null}
    </div>
  );
  const loading = <Loader2 className="mx-auto my-12 size-6 animate-spin text-muted-foreground" />;
  const failed = (text: string) => <p role="alert" className="px-4 py-10 text-center text-sm text-destructive">{text}</p>;
  const messagesPane = conversations.isPending ? loading : conversations.isError ? failed("Conversations indisponibles pour le moment.") : sorted.length ? conversationList : query ? empty("Aucune conversation trouvée", "Essayez un autre nom ou identifiant.") : empty("Aucune conversation", "Écrivez à un membre PANU : votre conversation apparaîtra ici.", { label: "Nouveau message", run: () => pick("message") });
  const callsPane = (limit?: number) => calls.isPending ? loading : calls.isError ? failed("Historique des appels indisponible.") : callRows.length ? callList(limit ? callRows.slice(0, limit) : callRows) : empty("Aucun appel", "Vos appels audio et vidéo passés par PANU apparaîtront ici.", { label: "Nouvel appel", run: () => pick("audio") });

  return (
    <>
      <header className="bg-electric text-electric-foreground">
        <div className="mx-auto w-full max-w-2xl px-3 pb-9 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          {searching ? (
            <div className="flex h-12 items-center gap-2">
              <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-background px-4 text-foreground">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Membres, conversations, appels" aria-label="Rechercher dans Communication" className="min-w-0 flex-1 bg-transparent text-sm outline-hidden" />
              </label>
              <button type="button" aria-label="Fermer la recherche" onClick={() => { setSearching(false); setQuery(""); }} className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-electric-foreground/15"><X className="size-5" /></button>
            </div>
          ) : (
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
              <Link to="/" aria-label="Retour à l'accueil" className="flex size-10 items-center justify-center rounded-full hover:bg-electric-foreground/15"><ArrowLeft className="size-5" /></Link>
              <div className="min-w-0"><h1 className="text-[1.0625rem] font-bold leading-tight sm:text-xl">PANU Communication</h1><p className="truncate text-xs opacity-90">Restez connecté avec votre réseau</p></div>
              <div className="flex shrink-0 items-center">
                <button type="button" aria-label="Rechercher" onClick={() => setSearching(true)} className="flex size-10 items-center justify-center rounded-full hover:bg-electric-foreground/15"><Search className="size-5" /></button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><button type="button" aria-label="Menu Communication" className="flex size-10 items-center justify-center rounded-full hover:bg-electric-foreground/15"><MoreVertical className="size-5" /></button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56 p-1.5">
                    <DropdownMenuItem asChild><Link to="/communication/parametres"><Settings /> Paramètres</Link></DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setNotice("groupes")}><Users /> Nouveau groupe</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setNotice("chaines")}><Megaphone /> Mes chaînes</DropdownMenuItem>
                    <DropdownMenuItem asChild><Link to="/parametres/$section" params={{ section: "documents-legaux" }}><HelpCircle /> Aide et support</Link></DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setNotice("apropos")}><Info /> À propos</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="-mt-6 rounded-t-3xl bg-background px-3 pt-3">
        {mode === "contacts" ? (
          <section className="space-y-3 pb-4">
            <button type="button" onClick={() => go(keepTab)} className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm font-medium"><ArrowLeft className="size-4" /> Conversations</button>
            {user ? <PhoneContacts userId={user.id} busy={busy} onAction={(id, action) => void contact({ id }, action === "video" ? "video" : action === "audio" ? "audio" : "message")} /> : null}
            <Link to="/personnes" search={{ onglet: "decouvrir" }} className="block rounded-xl border border-border px-3 py-3 text-center text-sm font-semibold text-electric">Retrouver des membres PANU</Link>
          </section>
        ) : (
          <>
            <div role="tablist" aria-label="Catégories" className="flex gap-2 overflow-x-auto pb-1">
              {HUB_TABS.map((item) => (
                <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => go(item === "tous" ? {} : { onglet: item })} className={cn("h-9 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors", tab === item ? "bg-electric text-electric-foreground" : "border border-border bg-surface text-foreground")}>{HUB_TAB_LABELS[item]}</button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1 border-b border-border pb-3">
              {shortcuts.map(({ label, Icon, run }) => (
                <button key={label} type="button" onClick={run} className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl py-1 text-center">
                  <span className="flex size-12 items-center justify-center rounded-full bg-electric/12 text-electric"><Icon className="size-5" /></span>
                  <span className="text-[0.6875rem] font-medium leading-tight text-foreground">{label}</span>
                </button>
              ))}
            </div>

            <div role="tabpanel" className="pb-24">
              {tab === "messages" ? messagesPane : null}
              {tab === "appels" ? callsPane() : null}
              {tab === "groupes" ? empty("Aucun groupe", "Les groupes PANU ne sont pas encore ouverts : ils arrivent à la prochaine étape de l'espace Communication.") : null}
              {tab === "tous" ? (
                <>
                  {messagesPane}
                  {callRows.length ? <><h2 className="mt-2 border-t border-border px-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Appels récents</h2>{callsPane(3)}</> : null}
                </>
              ) : null}
              {searching && query.trim().length >= 2 ? (
                <section className="mt-2 border-t border-border pt-3">
                  <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Membres PANU</h2>
                  {members.isFetching ? loading : members.isError ? failed("Recherche indisponible pour le moment.") : found.length ? (
                    <ul>{found.map((person) => (
                      <li key={person.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 px-1 py-2.5 last:border-b-0">
                        <HubAvatar url={person.avatarUrl} className="size-10" />
                        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{person.displayName}</span><span className="block truncate text-xs text-muted-foreground">@{person.username}</span></span>
                        <button type="button" disabled={busy} aria-label={`Écrire à ${person.displayName}`} onClick={() => void contact(person, "message")} className="flex size-10 items-center justify-center rounded-full bg-electric/10 text-electric disabled:opacity-50"><MessageSquareText className="size-5" /></button>
                      </li>
                    ))}</ul>
                  ) : <p className="px-1 py-4 text-sm text-muted-foreground">Aucun autre membre trouvé.</p>}
                </section>
              ) : null}
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-electric/8 px-3 py-2.5">
                <span className="flex min-w-0 items-center gap-2"><ShieldCheck className="size-5 shrink-0 text-electric" /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-foreground">Espace privé</span><span className="block truncate text-xs text-muted-foreground">Visible par vous et vos correspondants</span></span></span>
                <PushEnableButton label="Alertes" />
              </div>
            </div>
          </>
        )}
      </div>

      {mode === "contacts" ? null : (
        <button type="button" aria-label="Nouvelle action" onClick={() => setActions(true)} className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex size-14 items-center justify-center rounded-full bg-electric text-electric-foreground shadow-lg transition-transform active:scale-95 sm:right-[max(1rem,calc(50vw-20rem))]"><MessageSquarePlus className="size-6" /></button>
      )}

      <Sheet open={actions} onOpenChange={setActions}>
        <SheetContent side="bottom" className="mx-auto w-full max-w-2xl rounded-t-3xl px-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <SheetHeader className="px-1 text-left"><SheetTitle>Nouveau</SheetTitle><SheetDescription>Que souhaitez-vous commencer ?</SheetDescription></SheetHeader>
          <ul>
            {sheetActions.map(({ label, hint, Icon, run }) => (
              <li key={label}><button type="button" onClick={run} className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-muted">
                <span className="flex size-11 items-center justify-center rounded-full bg-electric/12 text-electric"><Icon className="size-5" /></span>
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{label}</span><span className="block truncate text-xs text-muted-foreground">{hint}</span></span>
              </button></li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>

      <ContactPicker action={picker} people={people} selfId={user?.id} busy={busy} onPick={(person, action) => void contact(person, action)} onClose={() => go(keepTab)} />

      <Dialog open={Boolean(notice)} onOpenChange={(open) => { if (!open) setNotice(null); }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader><DialogTitle>{notice ? NOTICES[notice].title : ""}</DialogTitle><DialogDescription className="text-left leading-relaxed">{notice ? NOTICES[notice].body : ""}</DialogDescription></DialogHeader>
        </DialogContent>
      </Dialog>
    </>
  );
}
