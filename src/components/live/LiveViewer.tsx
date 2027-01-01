import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Eye, Flag, Gift, Mic, MicOff, MoreHorizontal, Video, VideoOff, Radio, ShieldAlert, SignalLow, Smartphone, Users, Volume2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FollowButton } from "@/components/profile/FollowButton";
import { ShareMenu } from "@/components/share/ShareMenu";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { joinLive, publicLives, stopReportedLive, viewerPresence, type LiveSummary } from "@/lib/live.functions";
import { giftBroadcastQuantity, isServerGiftBroadcast, isWatchingLive, liveAndroidIntent, liveShareTitle, panelGridClass } from "@/lib/live-rules";
import { LiveInviteMenu } from "./LiveInviteMenu";
import { LiveGiftPanel } from "./LiveGiftPanel";
import { useLiveRoom, type RoomMessage } from "@/hooks/useLiveRoom";
import { useLiveArrivals } from "@/hooks/useLiveArrivals";
import { RoomAudio, RoomVideo } from "./RoomTrack";
import { getGiftCatalogue } from "@/lib/gifts.functions";
import { useLivePanel } from '@/hooks/useLivePanel';
import { PanelInvitation } from './PanelControls';
import { LiveStage, LiveHearts } from './LiveStage';
import { useLiveExperience } from '@/hooks/useLiveExperience';
import { useDataMode } from '@/hooks/useDataMode';
import { LiveChat } from "./LiveChat";
import { liveNetNotice, rejoinDelay, shouldAutoRejoin } from "@/lib/live-network-rules";
import { LiveGiftAnimation } from "./LiveGiftAnimation";
import { giftShowDuration } from "@/lib/gifts-rules";

type PlayState = "idle" | "connecting" | "playing" | "error";

/** Lecteur spectateur : rejoint la salle LiveKit du direct en réception seule (publication réservée aux invités acceptés). */
export function LiveViewer({ initial }: { initial: LiveSummary }) {
  const id = initial.id;
  const { user } = useAuth();
  const navigate = useNavigate();
  const watchToken = useRef<string | null>(null);
  const busy = useRef(false);
  const attempts = useRef(0);
  const rejoinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presenceQueue = useRef(Promise.resolve());
  const [androidBrowser, setAndroidBrowser] = useState(false);
  const [play, setPlay] = useState<PlayState>("idle");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [giftOpen, setGiftOpen] = useState(false);
  const [sheet, setSheet] = useState<"" | "panel" | "more" | "join">("");

  const liveQuery = useQuery({
    queryKey: ["live", id],
    queryFn: async () => (await publicLives({ data: { streamId: id } }))[0] ?? null,
    initialData: initial,
    // La fin du direct et les changements arrivent aussi par la salle : inutile d'interroger le serveur toutes les 2 s.
    refetchInterval: 6_000,
  });
  const live = liveQuery.data ?? { ...initial, status: "ended" as const };
  const active = live.status !== "ended";
  const isHost = user?.id === live.hostId;
  const experience = useLiveExperience(active ? id : null);
  const {mode:dataMode} = useDataMode();
  const [hearts, setHearts] = useState<{ id: number; x: number }[]>([]);
  const [likes, setLikes] = useState(0);
  const [giftShow, setGiftShow] = useState<{ id: string; giftId: string; sender: string; coinsSpent: string | null; quantity: number } | null>(null);
  function floatHeart() { const h = { id: Date.now() + Math.random(), x: Math.random() * 40 }; setHearts(l => [...l.slice(-16), h]); setTimeout(() => setHearts(l => l.filter(x => x.id !== h.id)), 2200); }
  const { arrivals, receive: receiveArrival } = useLiveArrivals(user?.id);
  const onRoom = (m: RoomMessage, from: string | undefined) => {
    experience.receive(m, from);
    receiveArrival(m, from);
    if (isServerGiftBroadcast(m, from)) { const coinsSpent=typeof m.coinsSpent==='string'&&/^[1-9]\d*$/.test(m.coinsSpent)?m.coinsSpent:null; const g = { id: m.id, giftId: m.giftId, sender: String(m.sender ?? 'Membre PANU'), coinsSpent, quantity: giftBroadcastQuantity(m.quantity) }; setGiftShow(g); }
  };
  const lkRoom = useLiveRoom(onRoom);
  const hostTile = lkRoom.tiles.find(t => t.identity === initial.hostId);
  const guestTiles = lkRoom.tiles.filter(t => t.identity !== initial.hostId && (t.video || t.audio));
  const panel=useLivePanel(active?id:null,user?.id,isHost,lkRoom);
  const { rejoindre } = useSearch({ from: '/live_/$streamId' });
  const autoJoin = useRef(false);
  // Accepted from a PANU notification: accept the real seat, then publish camera + mic in the same LiveKit room.
  useEffect(() => { if (!rejoindre || autoJoin.current || panel.mine?.status !== 'invited' || lkRoom.state !== 'connected') return; autoJoin.current = true; void panel.act('accept').then(ok => { if (ok) void panel.join(); }); }, [rejoindre, panel.mine?.status, lkRoom.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const avatarOf = (identity: string) => panel.data?.members.find(m => m.userId === identity)?.avatarUrl ?? null;
  const me = lkRoom.tiles.find(t => t.isLocal);
  const catalogue = useQuery({ queryKey: ['panu-gifts', 'catalogue'], queryFn: () => getGiftCatalogue(), enabled: Boolean(giftShow) });
  const shownGift = giftShow ? catalogue.data?.find(g => g.id === giftShow.giftId) : undefined;
  useEffect(() => { if (!giftShow) return; const timer = setTimeout(() => setGiftShow(c => (c?.id === giftShow.id ? null : c)), giftShowDuration(shownGift)); return () => clearTimeout(timer); }, [giftShow, shownGift]);
  /** Tap = free heart, never a paid gift, never a wallet debit. */
  function tapHeart(x=88,y=72) { if (lkRoom.state !== 'connected') return; experience.tap(x,y); }
  /** Reprise automatique après une coupure complète, avec des attentes croissantes ; false = on laisse la main au spectateur. */
  function scheduleRejoin() {
    const delay = rejoinDelay(attempts.current); if (delay === null) return false;
    if (rejoinTimer.current) clearTimeout(rejoinTimer.current);
    rejoinTimer.current = setTimeout(() => { attempts.current += 1; void rewatch.current(true); }, delay);
    return true;
  }
  useEffect(() => {
    if (lkRoom.state === 'connected') { attempts.current = 0; setPlay(hostTile?.video || hostTile?.audio || dataMode==='max' ? 'playing' : 'connecting'); }
    if (lkRoom.state === 'reconnecting') setPlay('connecting');
    if (lkRoom.state === 'disconnected' && watchToken.current) {
      void liveQuery.refetch();
      if (shouldAutoRejoin(lkRoom.dropReason) && scheduleRejoin()) { setPlay('connecting'); setError(''); }
      else { setPlay('error'); setError('Connexion au direct perdue. Touchez « Regarder » pour réessayer.'); }
    }
  }, [lkRoom.state, hostTile?.video, hostTile?.audio]); // eslint-disable-line react-hooks/exhaustive-deps

  const staffQuery = useQuery({
    queryKey: ["my-staff-role", user?.id],
    enabled: Boolean(user),
    queryFn: async () => (await supabase.rpc("my_staff_role")).data ?? null,
  });

  function disconnect() {
    if (rejoinTimer.current) { clearTimeout(rejoinTimer.current); rejoinTimer.current = null; }
    const token = watchToken.current;
    watchToken.current = null;
    if(token) void viewerPresence({data:{watchToken:token,leave:true}}).catch(()=>undefined);
    void lkRoom.disconnect();
  }

  async function watch(auto = false) {
    if(busy.current) return;
    busy.current = true;
    if (!auto) attempts.current = 0;
    setError("");
    setPlay("connecting");
    try {
      disconnect();
      const joined = await joinLive({ data: { streamId: id } });
      watchToken.current = joined.watchToken;
      await lkRoom.connect(joined.url, joined.token);
    } catch (e) {
      disconnect();
      // Réseau coupé ou serveur momentanément injoignable : nouvel essai seul. Direct terminé ou accès refusé : on s'arrête.
      const fatal = e instanceof Error && /termin|refus|exclu|autoris/i.test(e.message);
      if (!fatal && scheduleRejoin()) { setPlay("connecting"); return; }
      setPlay("error");
      setError(e instanceof Error ? e.message : "Lecture impossible.");
    } finally {
      busy.current = false;
    }
  }

  const rewatch = useRef(watch); rewatch.current = watch;

  // Public playback: authentication is only required for participation.
  useEffect(() => {
    if (isHost || initial.status === "ended") return;
    void watch();
    return () => {
      disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, id]);

  // Buffering/hidden tabs stop presence without destroying the receiving session.
  useEffect(() => {
    const beat = () => {
      const token = watchToken.current;
      if (!token) return;
      const playing = isWatchingLive({ playing:play==='playing', paused:false, connected:lkRoom.state==='connected', visible:document.visibilityState==='visible', readyState:4 });
      presenceQueue.current = presenceQueue.current.catch(()=>undefined).then(async () => {
        if(watchToken.current===token) await viewerPresence({data:{watchToken:token,leave:false,playing}}).catch(()=>undefined);
      });
    };
    beat(); const timer = setInterval(beat, 4_000);
    document.addEventListener('visibilitychange',beat);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',beat); };
  }, [play, id]);

  useEffect(() => {
    setAndroidBrowser(/Android/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches);
  }, []);

  useEffect(() => {
    const exit = () => { const token=watchToken.current; if(token) navigator.sendBeacon('/api/public/live-leave',token); };
    const online = () => { if(active && !isHost && !busy.current && !['connected','reconnecting','connecting'].includes(lkRoom.state)) void watch(); };
    window.addEventListener('pagehide',exit); window.addEventListener('online',online);
    return () => {window.removeEventListener('pagehide',exit);window.removeEventListener('online',online);};
  }, [active,isHost,lkRoom.state]);

  // Le créateur a terminé : on coupe la lecture.
  useEffect(() => {
    if (!active && watchToken.current) {
      disconnect();
      setPlay("idle");
    }
  }, [active]);

  async function leave() {
    disconnect();
    void navigate({ to: "/live" });
  }

  async function report() {
    if (!user || !reason.trim()) return;
    const { error: e } = await supabase
      .from("live_reports")
      .insert({ stream_id: id, reporter_id: user.id, reason: reason.trim().slice(0, 500) });
    if (e) {
      toast.error(e.code === "23505" ? "Vous avez déjà signalé ce direct." : "Signalement impossible.");
      return;
    }
    toast.success("Signalement envoyé à l'équipe PANU.");
    setReportOpen(false);
    setReason("");
  }

  async function staffStop() {
    if (!window.confirm("Arrêter ce direct pour tous les spectateurs ?")) return;
    try {
      await stopReportedLive({ data: { streamId: id } });
      toast.success("Direct arrêté.");
      void liveQuery.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Arrêt impossible.");
    }
  }

  const badge = live.status === "live" ? "LIVE" : live.status === "paused" ? "EN PAUSE" : "TERMINÉ";
  const shareUrl = `https://panu.site/live/${id}`;
  const hostPerson = experience.data?.people.find(p => p.host);
  const multi = (experience.data?.people.length ?? 1) > 1;
  const canRequest = !panel.mine || ['left', 'rejected', 'expired'].includes(panel.mine.status);
  const row = "flex w-full items-center gap-3 rounded-xl bg-muted p-3 text-left";

  return (
    <>
      <section className={"live-frame fixed inset-0 z-[60] overflow-hidden bg-background text-on-media" + (multi ? " live-stage-with-grid" : "")}>
        <div className="absolute inset-0" onClick={e=>{if((e.target as HTMLElement).closest('button,a,input'))return;const r=e.currentTarget.getBoundingClientRect();tapHeart((e.clientX-r.left)/r.width*100,(e.clientY-r.top)/r.height*100);}}>
          <LiveStage experience={experience} tiles={lkRoom.tiles} hostId={initial.hostId} speakerId={lkRoom.speaker} levels={{ ...lkRoom.peerNet, ...(user ? { [user.id]: lkRoom.net } : {}) }}/>
        </div>
        <RoomAudio tiles={lkRoom.tiles} muted={muted} />
        <LiveHearts experience={experience}/>
        <div className="live-shade-top" />
        <div className="live-shade-bottom" />
        {giftShow ? shownGift ? <LiveGiftAnimation key={giftShow.id} gift={shownGift} senderName={giftShow.sender} coinsSpent={giftShow.coinsSpent} quantity={giftShow.quantity} /> : <div role="status" className="pointer-events-none absolute left-4 top-40 z-20 flex w-64 items-center gap-3 rounded-2xl border border-gold/40 bg-media-scrim p-3 shadow-xl backdrop-blur-md"><Gift className="size-12 text-gold" /><div><p className="text-sm font-semibold text-gold">{giftShow.sender}</p><p className="text-xs">a envoyé un cadeau</p></div></div> : null}
        {active && play !== "playing" ? (
          <div className="absolute inset-0 z-[1] flex items-center justify-center bg-background/40">
            {isHost ? (
              <Button asChild>
                <Link to="/studio-live">Retour au studio</Link>
              </Button>
            ) : (
              <Button onClick={() => void watch()} disabled={play === "connecting"}>
                <Radio />
                {play === "connecting" ? "Connexion…" : "Regarder"}
              </Button>
            )}
          </div>
        ) : null}
        {!active ? <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center gap-4 bg-background/70 px-6 text-center text-foreground"><Radio className="size-10 text-muted-foreground" /><p className="font-display text-xl font-bold">Ce direct est terminé</p><Button asChild><Link to="/live">Voir les autres lives</Link></Button></div> : null}

        <header className="absolute inset-x-0 top-0 z-[2] space-y-2 px-3 pt-[max(env(safe-area-inset-top),10px)]">
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 items-center gap-2 rounded-full bg-media-scrim p-1 backdrop-blur-md">
              <Link to="/@{$username}" params={{ username: live.hostUsername }} className="flex min-w-0 items-center gap-2">
                {live.hostAvatarUrl ? (
                  <img src={live.hostAvatarUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-foreground">
                    {live.hostDisplayName.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0 leading-tight">
                  <span className="block max-w-[7.5rem] truncate text-sm font-semibold">{live.hostDisplayName}</span>
                  <span className="block truncate text-[11px] opacity-80" aria-label={`${experience.data?.hearts ?? 0} J’aime reçus pendant ce direct`}>♥ {(experience.data?.hearts ?? 0).toLocaleString('fr-FR')} J’aime</span>
                </span>
              </Link>
              {!isHost ? <FollowButton profileId={live.hostId} username={live.hostUsername} compact /> : <span className="w-2" />}
            </div>
            <span className="flex-1" />
            <span className="live-chip shrink-0 py-1.5 text-sm font-semibold" aria-label={`${live.viewersCount} spectateurs en ligne`}><Users className="size-4" /><span className="tabular-nums">{live.viewersCount.toLocaleString('fr-FR')}</span></span>
            <button type="button" aria-label="Quitter" className="live-round" onClick={() => void leave()}><X className="size-5" /></button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className={"live-chip " + (live.status === "live" ? "bg-live-red" : "")}>{live.status === "live" ? <span className="size-1.5 animate-pulse rounded-full bg-on-media" /> : null}{badge}{live.sourceKind === "prerecorded" ? " · PRÉENREGISTRÉ" : ""}</span>
            {play === "playing" && liveNetNotice(lkRoom.net) ? <span role="status" className="live-chip"><SignalLow className="size-3.5" />{liveNetNotice(lkRoom.net)}</span> : null}
            <span className="live-chip"><Eye className="size-3.5" />{live.totalViews.toLocaleString('fr-FR')} vues</span>
            {play === "playing" && muted ? (
              <button type="button" className="live-chip bg-primary py-1 text-primary-foreground" onClick={() => { setMuted(false); void lkRoom.startAudio(); }}>
                <Volume2 className="size-3.5" />
                Activer le son
              </button>
            ) : null}
          </div>
        </header>

        <div className="absolute inset-x-0 bottom-0 z-[2] space-y-2 px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          {experience.data?.title || experience.data?.description ? <details className="live-text-shadow max-w-[78%] text-sm"><summary className="truncate font-semibold">{experience.data.title || 'À propos de ce direct'}</summary><p className="max-h-20 overflow-auto whitespace-pre-wrap break-words text-xs">{experience.data.description}</p></details> : null}
          {error ? <p role="alert" className="live-chip text-xs">{error}</p> : null}
          {active && !isHost && user ? <div className="flex flex-wrap gap-2 text-foreground"><PanelInvitation panel={panel}/>{panel.connected&&me?<><Button size="sm" variant="outline" disabled={panel.mine?.muted} aria-label={me.micOn?'Couper mon micro':'Activer mon micro'} onClick={()=>void lkRoom.setMuted('mic',me.micOn)}>{me.micOn?<Mic/>:<MicOff/>}{panel.mine?.muted?'Micro coupé par l’hôte':me.micOn?'Micro':'Micro coupé'}</Button><Button size="sm" variant="outline" disabled={panel.mine?.cameraOff} aria-label={me.camOn?'Couper ma caméra':'Activer ma caméra'} onClick={()=>void lkRoom.setMuted('camera',me.camOn)}>{me.camOn?<Video/>:<VideoOff/>}{panel.mine?.cameraOff?'Caméra coupée par l’hôte':'Caméra'}</Button></>:null}</div> : null}
          {active ? <LiveChat streamId={id} overlay onHeart={()=>tapHeart()} arrivals={arrivals} actions={<>
            {!isHost ? <button type="button" className="live-round" aria-label="Rejoindre en invité" onClick={() => setSheet(user ? "panel" : "join")}><Users className="size-5" /></button> : null}
            {!isHost ? <button type="button" className="live-round" aria-label="Envoyer un cadeau" onClick={() => user ? setGiftOpen(true) : setSheet("join")}><Gift className="size-5 text-gold" /></button> : null}
            <ShareMenu iconOnly className="live-round" url={shareUrl} title={liveShareTitle({ status: live.status, hostDisplayName: live.hostDisplayName, title: live.title })} />
            <button type="button" className="live-round" aria-label="Plus d’options" onClick={() => setSheet("more")}><MoreHorizontal className="size-5" /></button>
          </>} /> : null}
        </div>

        {sheet ? (
          <div className="absolute inset-0 z-10 flex items-end bg-media-scrim" onClick={() => setSheet("")}>
            <div className="max-h-[80dvh] w-full space-y-3 overflow-y-auto rounded-t-3xl bg-card p-4 pb-[max(env(safe-area-inset-bottom),20px)] text-card-foreground" onClick={e => e.stopPropagation()}>
              <div className="mx-auto h-1 w-10 rounded-full bg-muted" aria-hidden="true" />
              {sheet === "panel" ? <><h2 className="font-semibold">Rejoindre en invité</h2>
                <p className="text-sm text-muted-foreground">{panel.data?.open ? 'Demandez à l’hôte de vous faire monter dans le direct avec votre caméra et votre micro.' : 'L’hôte n’accepte pas d’invités pour le moment.'}</p>
                {panel.error ? <p role="alert" className="text-sm text-destructive">{panel.error}</p> : null}
                {canRequest ? <Button className="w-full" disabled={!panel.data?.open} onClick={() => void panel.act('request')}>Demander à rejoindre le panel</Button> : <p role="status" className="rounded-xl bg-muted p-3 text-sm">{panel.mine?.status === 'requested' ? 'Demande envoyée : l’hôte doit l’accepter.' : panel.mine?.status === 'connected' ? 'Vous êtes dans le direct.' : 'Votre place est en préparation.'}</p>}</> : null}
              {sheet === "join" ? <><h2 className="font-semibold">Rejoindre PANU</h2><p className="text-sm text-muted-foreground">Un compte est nécessaire pour envoyer un cadeau ou monter dans le direct. Vous pouvez continuer à regarder sans compte.</p><Button asChild className="w-full"><Link to="/inscription" target="_blank">Créer un compte</Link></Button><Button asChild variant="outline" className="w-full"><Link to="/connexion" target="_blank">J’ai déjà un compte</Link></Button></> : null}
              {sheet === "more" ? <><h2 className="font-semibold">Options</h2>
                <div className="flex flex-wrap gap-2"><LiveInviteMenu streamId={id} title={live.title} />
                {androidBrowser ? <Button asChild variant="outline"><a href={liveAndroidIntent(id)}><Smartphone />Ouvrir dans l’application</a></Button> : null}</div>
                {user && !isHost && active ? <button type="button" className={row} onClick={() => { setSheet(""); setReportOpen(true); }}><Flag />Signaler ce direct</button> : null}
                {staffQuery.data && active && !isHost ? <button type="button" className={row + " text-destructive"} onClick={() => void staffStop()}><ShieldAlert />Arrêter (modération)</button> : null}</> : null}
              <button type="button" onClick={() => setSheet("")} className="w-full rounded-xl bg-muted p-3 font-medium">Fermer</button>
            </div>
          </div>
        ) : null}
      </section>

      <Dialog open={giftOpen} onOpenChange={setGiftOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Envoyer un cadeau dans ce LIVE</DialogTitle></DialogHeader><LiveGiftPanel streamId={id} /></DialogContent></Dialog>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Signaler ce direct</DialogTitle>
          </DialogHeader>
          <textarea
            aria-label="Motif du signalement"
            placeholder="Expliquez le problème (contenu choquant, arnaque, droits d'auteur…)"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="min-h-28 w-full rounded-md border border-input bg-background p-3 text-sm"
          />
          <Button onClick={() => void report()} disabled={!reason.trim()}>
            Envoyer le signalement
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
