import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Eye, Flag, Gift, LogOut, Mic, MicOff, Video, VideoOff, Radio, ShieldAlert, Smartphone, Users, Volume2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FollowButton } from "@/components/profile/FollowButton";
import { ShareMenu } from "@/components/share/ShareMenu";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { joinLive, publicLives, stopReportedLive, viewerPresence, type LiveSummary } from "@/lib/live.functions";
import { isServerGiftBroadcast, isWatchingLive, liveAndroidIntent, liveShareTitle, panelGridClass } from "@/lib/live-rules";
import { LiveInviteMenu } from "./LiveInviteMenu";
import { LiveGiftPanel } from "./LiveGiftPanel";
import { useLiveRoom, type RoomMessage } from "@/hooks/useLiveRoom";
import { RoomAudio, RoomVideo } from "./RoomTrack";
import { getGiftCatalogue } from "@/lib/gifts.functions";
import { useLivePanel } from '@/hooks/useLivePanel';
import { MemberPrompt } from '@/components/auth/MemberPrompt';
import { PanelInvitation } from './PanelControls';
import { LiveStage, LiveHearts } from './LiveStage';
import { useLiveExperience } from '@/hooks/useLiveExperience';
import { useDataMode } from '@/hooks/useDataMode';
import { LiveChat } from "./LiveChat";
import { LiveGiftAnimation } from "./LiveGiftAnimation";

type PlayState = "idle" | "connecting" | "playing" | "error";

/** Lecteur spectateur : rejoint la salle LiveKit du direct en réception seule (publication réservée aux invités acceptés). */
export function LiveViewer({ initial }: { initial: LiveSummary }) {
  const id = initial.id;
  const { user } = useAuth();
  const navigate = useNavigate();
  const watchToken = useRef<string | null>(null);
  const busy = useRef(false);
  const presenceQueue = useRef(Promise.resolve());
  const [androidBrowser, setAndroidBrowser] = useState(false);
  const [play, setPlay] = useState<PlayState>("idle");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [giftOpen, setGiftOpen] = useState(false);

  const liveQuery = useQuery({
    queryKey: ["live", id],
    queryFn: async () => (await publicLives({ data: { streamId: id } }))[0] ?? null,
    initialData: initial,
    refetchInterval: 2_000,
  });
  const live = liveQuery.data ?? { ...initial, status: "ended" as const };
  const active = live.status !== "ended";
  const isHost = user?.id === live.hostId;
  const experience = useLiveExperience(active ? id : null);
  const {mode:dataMode} = useDataMode();
  const [hearts, setHearts] = useState<{ id: number; x: number }[]>([]);
  const [likes, setLikes] = useState(0);
  const [giftShow, setGiftShow] = useState<{ id: string; giftId: string; sender: string; coinsSpent: string | null } | null>(null);
  function floatHeart() { const h = { id: Date.now() + Math.random(), x: Math.random() * 40 }; setHearts(l => [...l.slice(-16), h]); setTimeout(() => setHearts(l => l.filter(x => x.id !== h.id)), 2200); }
  const onRoom = (m: RoomMessage, from: string | undefined) => {
    experience.receive(m, from);
    if (isServerGiftBroadcast(m, from)) { const coinsSpent=typeof m.coinsSpent==='string'&&/^[1-9]\d*$/.test(m.coinsSpent)?m.coinsSpent:null; const g = { id: m.id, giftId: m.giftId, sender: String(m.sender ?? 'Membre PANU'), coinsSpent }; setGiftShow(g); setTimeout(() => setGiftShow(c => (c?.id === g.id ? null : c)), 4500); }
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
  /** Tap = free heart, never a paid gift, never a wallet debit. */
  function tapHeart(x=88,y=72) { if (lkRoom.state !== 'connected') return; experience.tap(x,y); }
  useEffect(() => { if (lkRoom.state === 'connected') setPlay(hostTile?.video || hostTile?.audio || dataMode==='max' ? 'playing' : 'connecting'); if (lkRoom.state === 'reconnecting') setPlay('connecting'); if (lkRoom.state === 'disconnected' && watchToken.current) { setPlay('error'); setError('Connexion au direct perdue. Touchez « Regarder » pour réessayer.'); } }, [lkRoom.state, hostTile?.video]);

  const staffQuery = useQuery({
    queryKey: ["my-staff-role", user?.id],
    enabled: Boolean(user),
    queryFn: async () => (await supabase.rpc("my_staff_role")).data ?? null,
  });

  function disconnect() {
    const token = watchToken.current;
    watchToken.current = null;
    if(token) void viewerPresence({data:{watchToken:token,leave:true}}).catch(()=>undefined);
    void lkRoom.disconnect();
  }

  async function watch() {
    if(busy.current) return;
    busy.current = true;
    setError("");
    setPlay("connecting");
    try {
      disconnect();
      const joined = await joinLive({ data: { streamId: id } });
      watchToken.current = joined.watchToken;
      await lkRoom.connect(joined.url, joined.token);
    } catch (e) {
      disconnect();
      setPlay("error");
      setError(e instanceof Error ? e.message : "Lecture impossible.");
    } finally {
      busy.current = false;
    }
  }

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
    const online = () => { if(active && !isHost && !busy.current) void watch(); };
    window.addEventListener('pagehide',exit); window.addEventListener('online',online);
    return () => {window.removeEventListener('pagehide',exit);window.removeEventListener('online',online);};
  }, [active,isHost]);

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

  const badge = live.status === "live" ? "EN DIRECT" : live.status === "paused" ? "EN PAUSE" : "DIRECT TERMINÉ";
  const shareUrl = `https://panu.site/live/${id}`;

  return (
    <>
      <section className="fixed inset-0 z-[60] overflow-hidden bg-background text-on-media">
        <div className="absolute inset-0">
          <div className="absolute inset-0" onClick={e=>{if((e.target as HTMLElement).closest('button,a,input'))return;const r=e.currentTarget.getBoundingClientRect();tapHeart((e.clientX-r.left)/r.width*100,(e.clientY-r.top)/r.height*100);}}>
            <LiveStage experience={experience} tiles={lkRoom.tiles} hostId={initial.hostId}/>
          </div>
          <RoomAudio tiles={lkRoom.tiles} muted={muted} />
          <LiveHearts experience={experience}/>
          {giftShow ? shownGift ? <LiveGiftAnimation gift={shownGift} senderName={giftShow.sender} coinsSpent={giftShow.coinsSpent} /> : <div role="status" className="pointer-events-none absolute left-4 top-40 z-20 flex w-64 items-center gap-3 rounded-2xl border border-gold/40 bg-media-scrim p-3 shadow-xl backdrop-blur-md"><Gift className="size-12 text-gold" /><div><p className="text-sm font-semibold text-gold">{giftShow.sender}</p><p className="text-xs">a envoyé un cadeau</p></div></div> : null}
          <span
            className={`absolute left-3 top-[4.75rem] rounded-md px-2 py-1 text-xs font-bold ${
              live.status === "live" ? "bg-destructive text-destructive-foreground" : "bg-background/80"
            }`}
          >
            {badge}
            {live.sourceKind === "prerecorded" ? " · PRÉENREGISTRÉ" : ""}
          </span>
          <div className="absolute right-3 top-[4.75rem] flex flex-col items-end gap-1 text-xs font-semibold">
            <span className="flex items-center gap-1 rounded-md bg-media-scrim px-2 py-1"><Eye className="size-3.5" />{live.totalViews.toLocaleString('fr-FR')} vues</span>
            <span className="flex items-center gap-1 rounded-md bg-media-scrim px-2 py-1"><Users className="size-3.5" />{live.viewersCount.toLocaleString('fr-FR')} en ligne</span>
            <span className="rounded-md bg-media-scrim px-2 py-1">❤️ {(experience.data?.hearts ?? 0).toLocaleString('fr-FR')}</span>
          </div>
          {play === "playing" && muted ? (
            <Button size="sm" className="absolute right-3 top-32" onClick={() => { setMuted(false); void lkRoom.startAudio(); }}>
              <Volume2 />
              Activer le son
            </Button>
          ) : null}
          {active && play !== "playing" ? (
            <div className="absolute inset-0 flex items-center justify-center bg-background/40">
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
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-media-scrim to-transparent p-3 pt-[max(0.75rem,env(safe-area-inset-top))] [&>*]:pointer-events-auto">
        <div className="flex items-center gap-3">
          <Link to="/@{$username}" params={{ username: live.hostUsername }} className="flex min-w-0 flex-1 items-center gap-3">
            {live.hostAvatarUrl ? (
              <img src={live.hostAvatarUrl} alt="" className="size-11 rounded-full object-cover" />
            ) : (
              <span className="flex size-11 items-center justify-center rounded-full bg-muted font-semibold">
                {live.hostDisplayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate font-semibold">{live.hostDisplayName}</span>
              <span className="block truncate text-xs opacity-80">{experience.data?.people.find(p=>p.host)?.followers.toLocaleString('fr-FR') ?? '…'} abonnés</span>
            </span>
          </Link>
          {!isHost ? <FollowButton profileId={live.hostId} username={live.hostUsername} compact /> : null}
          <Button variant="ghost" size="icon" aria-label="Quitter" className="text-on-media" onClick={() => void leave()}><LogOut /></Button>
        </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-media-scrim to-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {experience.data?.title || experience.data?.description ? <details className="text-sm"><summary className="max-w-full truncate font-semibold">{experience.data.title || 'À propos de ce direct'}</summary><p className="max-h-20 overflow-auto whitespace-pre-wrap break-words text-xs">{experience.data.description}</p></details> : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {panel.error?<p role="alert" className="text-sm text-destructive">{panel.error}</p>:null}
        {active&&!isHost?(user?<><div className="flex flex-wrap gap-2 text-foreground"><PanelInvitation panel={panel}/>{panel.connected&&me?<><Button variant="outline" disabled={panel.mine?.muted} aria-label={me.micOn?'Couper mon micro':'Activer mon micro'} onClick={()=>void lkRoom.setMuted('mic',me.micOn)}>{me.micOn?<Mic/>:<MicOff/>}{panel.mine?.muted?'Micro coupé par l’hôte':me.micOn?'Micro':'Micro coupé'}</Button><Button variant="outline" disabled={panel.mine?.cameraOff} aria-label={me.camOn?'Couper ma caméra':'Activer ma caméra'} onClick={()=>void lkRoom.setMuted('camera',me.camOn)}>{me.camOn?<Video/>:<VideoOff/>}{panel.mine?.cameraOff?'Caméra coupée par l’hôte':'Caméra'}</Button></>:null}{!panel.mine||['left','rejected','expired'].includes(panel.mine.status)?<Button variant="outline" disabled={!panel.data?.open} onClick={()=>void panel.act('request')}>Demander à rejoindre le panel</Button>:null}</div></>:<MemberPrompt label="Rejoindre le panel"/>):null}
        {active ? <LiveChat streamId={id} overlay onHeart={()=>tapHeart()} /> : null}
        <div className="flex flex-wrap gap-2 text-foreground">
          {androidBrowser ? <Button asChild variant="outline"><a href={liveAndroidIntent(id)}><Smartphone />Ouvrir dans l’application</a></Button> : null}
          {active && !isHost && user ? <Button variant="outline" onClick={() => setGiftOpen(true)}><Gift />Cadeau</Button> : null}
          <LiveInviteMenu streamId={id} title={live.title} />
          <ShareMenu
            url={shareUrl}
            title={liveShareTitle({ status: live.status, hostDisplayName: live.hostDisplayName, title: live.title })}
          />
          {user && !isHost && active ? (
            <Button variant="outline" onClick={() => setReportOpen(true)}>
              <Flag />
              Signaler
            </Button>
          ) : null}
          {staffQuery.data && active && !isHost ? (
            <Button variant="destructive" onClick={() => void staffStop()}>
              <ShieldAlert />
              Arrêter (modération)
            </Button>
          ) : null}
        </div>
        {!active ? <p className="text-sm">Ce direct est terminé.</p> : null}
        </div>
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
