import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Eye, Flag, Gift, LogOut, Radio, ShieldAlert, Smartphone, Users, Volume2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FollowButton } from "@/components/profile/FollowButton";
import { ShareMenu } from "@/components/share/ShareMenu";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { joinLive, liveAnswer, publicLives, stopReportedLive, viewerPresence, type LiveSummary } from "@/lib/live.functions";
import { isWatchingLive, liveAndroidIntent, liveShareTitle, panelGridClass } from "@/lib/live-rules";
import { LiveInviteMenu } from "./LiveInviteMenu";
import { LiveGiftPanel } from "./LiveGiftPanel";
import { waitIce } from "@/lib/live-peer";
import { useLivePanel } from '@/hooks/useLivePanel';
import { MemberPrompt } from '@/components/auth/MemberPrompt';
import { PanelInvitation } from './PanelControls';
import { PanelMedia } from './PanelMedia';
import { LiveChat } from "./LiveChat";

type PlayState = "idle" | "connecting" | "playing" | "error";

/** Lecteur spectateur : reçoit le flux Cloudflare du créateur (WebRTC, réception seule). */
export function LiveViewer({ initial }: { initial: LiveSummary }) {
  const id = initial.id;
  const { user } = useAuth();
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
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
  const panel=useLivePanel(active?id:null,user?.id,isHost);

  const staffQuery = useQuery({
    queryKey: ["my-staff-role", user?.id],
    enabled: Boolean(user),
    queryFn: async () => (await supabase.rpc("my_staff_role")).data ?? null,
  });

  function disconnect() {
    const token = watchToken.current;
    watchToken.current = null;
    if(token) void viewerPresence({data:{watchToken:token,leave:true}}).catch(()=>undefined);
    pc.current?.close();
    pc.current = null;
    if (video.current) video.current.srcObject = null;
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
      const peer = new RTCPeerConnection({ bundlePolicy: "max-bundle" });
      pc.current = peer;
      const stream = new MediaStream();
      peer.ontrack = (event) => {
        stream.addTrack(event.track);
        if (video.current && video.current.srcObject !== stream) {
          video.current.srcObject = stream;
          void video.current.play().catch(() => setPlay("idle"));
        }
      };
      peer.onconnectionstatechange = () => {
        if (["failed", "disconnected"].includes(peer.connectionState)) {
          setPlay("error");
        }
        if (peer.connectionState === "failed") {
          setPlay("error");
          setError("Connexion au direct perdue. Touchez « Regarder » pour réessayer.");
        }
      };
      await peer.setRemoteDescription(joined.offer);
      await peer.setLocalDescription(await peer.createAnswer());
      await waitIce(peer);
      const local = peer.localDescription;
      if (!local) throw new Error("Connexion vidéo non prête.");
      await liveAnswer({ data: { watchToken: joined.watchToken, answer: { type: "answer", sdp: local.sdp } } });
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
      const element = video.current;
      if (!token || !element) return;
      const playing = isWatchingLive({ playing:play==='playing', paused:element.paused, connected:pc.current?.connectionState==='connected', visible:document.visibilityState==='visible', readyState:element.readyState });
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
    if (!active && pc.current) {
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
      <section className="fixed inset-0 z-[60] overflow-hidden bg-media-scrim text-on-media">
        <div className="absolute inset-0">
          <video
            ref={video}
            autoPlay
            playsInline
            muted={muted}
            onPlaying={() => setPlay("playing")}
            onPause={() => setPlay("idle")}
            onWaiting={() => setPlay("connecting")}
            poster={live.coverUrl ?? undefined}
            className="h-full w-full object-cover"
          />
          {panel.remote.size || panel.connected ? <div className={'absolute inset-x-3 top-32 grid h-[40%] gap-2 '+(panel.data?.layout==='panel'?panelGridClass(panel.remote.size + (panel.connected ? 1 : 0),panel.data?.layout))}>{panel.connected&&panel.local?<PanelMedia stream={panel.local} name="Vous" muted cameraOff={panel.mine?.cameraOff}/>:null}{Array.from(panel.remote).map(([uid,m])=><PanelMedia key={uid} stream={m} name={panel.data?.members.find(x=>x.userId===uid)?.displayName??'Intervenant'} muted={muted} cameraOff={panel.data?.members.find(x=>x.userId===uid)?.cameraOff}/>)}</div>:null}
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
          </div>
          {play === "playing" && muted ? (
            <Button size="sm" className="absolute right-3 top-32" onClick={() => setMuted(false)}>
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
              {live.title && live.title !== "Live PANU" ? <span className="block truncate text-sm opacity-80">{live.title}</span> : null}
            </span>
          </Link>
          {!isHost ? <FollowButton profileId={live.hostId} username={live.hostUsername} compact /> : null}
          <Button variant="ghost" size="icon" aria-label="Quitter" className="text-on-media" onClick={() => void leave()}><LogOut /></Button>
        </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-media-scrim to-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {panel.error?<p role="alert" className="text-sm text-destructive">{panel.error}</p>:null}
        {active&&!isHost?(user?<><PanelInvitation panel={panel}/>{!panel.mine||['left','rejected','expired'].includes(panel.mine.status)?<Button variant="outline" disabled={!panel.data?.open} onClick={()=>void panel.act('request')}>Demander à rejoindre le panel</Button>:null}</>:<MemberPrompt label="Rejoindre le panel"/>):null}
        {active ? <LiveChat streamId={id} overlay /> : null}
        <div className="flex flex-wrap gap-2">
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
