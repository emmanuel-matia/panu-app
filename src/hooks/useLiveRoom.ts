import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room, Participant, Track, LocalTrack, LocalVideoTrack } from 'livekit-client';
import { useDataMode } from './useDataMode';
import type { DataMode } from '@/lib/prefs';
import { LIVE_AUDIO_BPS, LIVE_GUEST_TOP, LIVE_LAYERS, LIVE_NET_GRACE_MS, LIVE_NET_SAMPLE_MS, LIVE_NET_START, LIVE_TOP, livePublishPlan, liveSubscribePlan, nextNetState, type LiveLayer, type LiveNetLevel, type LiveNetQuality, type LiveNetSample, type LiveNetState } from '@/lib/live-network-rules';

export type RoomTile = { identity: string; name: string; isLocal: boolean; video: Track | null; audio: Track | null; camOn: boolean; micOn: boolean };
export type RoomState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type RoomMessage = { t: 'heart' } | { t: 'gift'; id: string; giftId: string; sender: string; coinsSpent?: string } | { t: string; [k: string]: unknown };

const RANK: Record<LiveLayer, number> = { low: 0, medium: 1, high: 2 };
const ridRank = (rid: string | undefined) => rid === 'q' ? 0 : rid === 'h' ? 1 : 2;
const isLevel = (v: unknown): v is LiveNetLevel => v === 'full' || v === 'reduced' || v === 'audio';

/** Mesure réelle de la liaison : qualité annoncée par le serveur de diffusion, pertes, latence et débit montant estimé. */
async function readNetSample(r: Room, senders: (RTCRtpSender | undefined)[]): Promise<LiveNetSample> {
  let quality = String(r.localParticipant.connectionQuality) as LiveNetQuality;
  // Essai en développement uniquement : permet de vérifier la réaction des flux réels à un réseau dégradé.
  if (import.meta.env.DEV) { const forced = (window as unknown as { __panuLiveNet?: LiveNetQuality }).__panuLiveNet; if (forced) quality = forced; }
  let lossPct: number | undefined, availableKbps: number | undefined, rttMs: number | undefined;
  for (const sender of senders) {
    if (!sender) continue;
    try {
      (await sender.getStats()).forEach((s: Record<string, unknown>) => {
        if (s['type'] === 'remote-inbound-rtp') {
          if (typeof s['fractionLost'] === 'number') lossPct = Math.max(lossPct ?? 0, s['fractionLost'] * 100);
          if (typeof s['roundTripTime'] === 'number') rttMs = Math.max(rttMs ?? 0, s['roundTripTime'] * 1000);
        }
        if (s['type'] === 'candidate-pair' && s['state'] === 'succeeded' && s['nominated'] !== false) {
          if (typeof s['availableOutgoingBitrate'] === 'number') availableKbps = s['availableOutgoingBitrate'] / 1000;
          if (typeof s['currentRoundTripTime'] === 'number') rttMs = Math.max(rttMs ?? 0, s['currentRoundTripTime'] * 1000);
        }
      });
    } catch { /* statistiques indisponibles sur ce navigateur : la qualité annoncée suffit */ }
  }
  return { quality, lossPct, availableKbps, rttMs };
}

/** One LiveKit room per call/live. livekit-client is loaded in the browser only. */
export function useLiveRoom(onMessage?: (m: RoomMessage, from: string | undefined) => void, options?: { preserveTracks?: boolean; quality?: DataMode }) {
  const { mode: preferredMode } = useDataMode(); const mode = options?.quality ?? preferredMode; const modeRef = useRef(mode); modeRef.current = mode;
  const preserveTracks = options?.preserveTracks ?? false;
  const room = useRef<Room | null>(null);
  const msg = useRef(onMessage); msg.current = onMessage;
  const [tiles, setTiles] = useState<RoomTile[]>([]);
  const [state, setState] = useState<RoomState>('idle');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [dropReason, setDropReason] = useState<number | null>(null);
  const [speaker, setSpeaker] = useState<string | null>(null); const speakerNow = useRef<{ id: string | null; at: number }>({ id: null, at: 0 });
  /** Palier réseau de cet appareil, et celui annoncé par les autres participants pour leur propre image. */
  const [net, setNet] = useState<LiveNetLevel>('full'); const netRef = useRef<LiveNetLevel>('full'); const netState = useRef<LiveNetState>(LIVE_NET_START);
  const [peerNet, setPeerNet] = useState<Record<string, LiveNetLevel>>({});
  /** Ce que la personne a choisi (caméra, micro) ; le réseau peut suspendre l'image sans changer ce choix. */
  const want = useRef({ camera: true, mic: true });
  const firstCap = useRef(new WeakMap<RTCRtpSender, number | undefined>());

  const refresh = useCallback(async () => {
    const r = room.current; if (!r) { setTiles([]); return; }
    const { Track } = await import('livekit-client');
    if (room.current !== r) return;
    const tile = (p: Participant, isLocal: boolean): RoomTile => {
      const v = p.getTrackPublication(Track.Source.Camera), a = p.getTrackPublication(Track.Source.Microphone);
      return { identity: p.identity, name: p.name || 'Membre PANU', isLocal, video: v?.track && !v.isMuted ? v.track : null, audio: a?.track && !a.isMuted ? a.track : null, camOn: Boolean(v && !v.isMuted), micOn: Boolean(a && !a.isMuted) };
    };
    setTiles([tile(r.localParticipant, true), ...Array.from(r.remoteParticipants.values()).map(p => tile(p, false))]);
  }, []);

  const resetNet = useCallback(() => { netState.current = LIVE_NET_START; netRef.current = 'full'; setNet('full'); setPeerNet({}); setSpeaker(null); speakerNow.current = { id: null, at: 0 }; }, []);
  const disconnect = useCallback(async () => { const r = room.current; room.current = null; setTiles([]); setState('idle'); resetNet(); if (r) await r.disconnect(!preserveTracks).catch(() => undefined); }, [preserveTracks, resetNet]);

  const muteTrack = useCallback(async (t: LocalTrack, muted: boolean) => {
    if (muted) { t.mediaStreamTrack.enabled = false; if (!t.isMuted) await t.mute(); }
    else { if (t.isMuted) await t.unmute(); t.mediaStreamTrack.enabled = true; }
  }, []);

  /**
   * Applique le palier courant à ce que l'appareil envoie, sans republier ni redémarrer les pistes :
   * couches vidéo au-dessus du palier désactivées, image suspendue en « son seul », son allégé.
   * `raise` rouvre les couches quand le palier remonte ou que la qualité choisie change.
   */
  const applyPlan = useCallback(async (raise = false) => {
    const r = room.current; if (!r) return;
    const { Track, VideoQuality } = await import('livekit-client');
    if (room.current !== r) return;
    const plan = livePublishPlan(modeRef.current, netRef.current);
    const cam = r.localParticipant.getTrackPublication(Track.Source.Camera)?.track as LocalVideoTrack | undefined;
    const mic = r.localParticipant.getTrackPublication(Track.Source.Microphone)?.track as LocalTrack | undefined;
    try {
      if (mic?.sender) { const p = mic.sender.getParameters(); const e = p.encodings[0]; if (e && e.maxBitrate !== plan.audioBitrate) { e.maxBitrate = plan.audioBitrate; await mic.sender.setParameters(p); } }
      if (cam) {
        if (raise && plan.video) cam.setPublishingQuality(plan.layer === 'low' ? VideoQuality.LOW : plan.layer === 'medium' ? VideoQuality.MEDIUM : VideoQuality.HIGH);
        const sender = cam.sender;
        if (sender && !raise) {
          const p = sender.getParameters(); let changed = false;
          if (p.encodings.length > 1) { for (const e of p.encodings) if (ridRank(e.rid) > RANK[plan.layer] && e.active !== false) { e.active = false; changed = true; } }
          else if (p.encodings[0]) {
            // Une seule couche (navigateur sans diffusion multicouche) : on plafonne son débit au lieu de la couper.
            const e = p.encodings[0]; if (!firstCap.current.has(sender)) firstCap.current.set(sender, e.maxBitrate);
            const cap = plan.layer === 'high' ? firstCap.current.get(sender) : Math.min(firstCap.current.get(sender) ?? Infinity, LIVE_LAYERS[plan.layer][2]);
            if (e.maxBitrate !== cap) { if (cap === undefined) delete e.maxBitrate; else e.maxBitrate = cap; changed = true; }
          }
          if (changed) await sender.setParameters(p);
        }
        const muted = !want.current.camera || !plan.video;
        if (cam.isMuted !== muted) { await muteTrack(cam, muted); void refresh(); }
      }
    } catch { /* un réglage refusé par le navigateur ne doit jamais interrompre le direct */ }
  }, [muteTrack, refresh]);

  const connect = useCallback(async (url: string, token: string) => {
    await disconnect(); setState('connecting'); setDropReason(null);
    const { Room, RoomEvent, VideoPreset } = await import('livekit-client');
    const r = new Room({
      adaptiveStream: { pixelDensity: 'screen' }, dynacast: true, disconnectOnPageLeave: true,
      // Coupure de réseau : LiveKit reprend la même session (sans redemander caméra ni micro) pendant 90 s.
      reconnectPolicy: { nextRetryDelayInMs: c => c.elapsedMs > 90_000 ? null : Math.min(6000, 300 + c.retryCount * c.retryCount * 300) },
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      publishDefaults: {
        stopMicTrackOnMute: !preserveTracks, dtx: true, red: true, degradationPreference: 'balanced',
        audioPreset: { maxBitrate: LIVE_AUDIO_BPS.full, priority: 'high' },
        simulcast: true, videoEncoding: { maxBitrate: LIVE_GUEST_TOP.bitrate, maxFramerate: LIVE_GUEST_TOP.fps },
        videoSimulcastLayers: [new VideoPreset(LIVE_LAYERS.low[0], LIVE_LAYERS.low[1], LIVE_LAYERS.low[2], LIVE_LAYERS.low[3], 'low')],
      },
    });
    room.current = r;
    const up = () => { if (room.current === r) void refresh(); };
    for (const ev of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ParticipantPermissionsChanged]) r.on(ev, up);
    r.on(RoomEvent.Reconnecting, () => setState('reconnecting'));
    r.on(RoomEvent.Reconnected, () => { setState('connected'); up(); });
    r.on(RoomEvent.Disconnected, reason => { if (room.current === r) { setDropReason(reason ?? 0); setState('disconnected'); } });
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!r.canPlaybackAudio));
    r.on(RoomEvent.ActiveSpeakersChanged, speakers => {
      const top = speakers[0]?.identity; const now = Date.now();
      // Pas de changement plus d'une fois toutes les 2,5 s : l'image au premier plan ne doit pas sauter.
      if (!top || room.current !== r || top === speakerNow.current.id || now - speakerNow.current.at < 2500) return;
      speakerNow.current = { id: top, at: now }; setSpeaker(top);
    });
    r.on(RoomEvent.ParticipantConnected, p => { msg.current?.({ t: 'presence', event: 'joined', identity: p.identity, name: p.name }, undefined); });
    r.on(RoomEvent.ParticipantDisconnected, p => { setPeerNet(({ [p.identity]: _gone, ...rest }) => rest); msg.current?.({ t: 'presence', event: 'left', identity: p.identity, name: p.name }, undefined); });
    r.on(RoomEvent.DataReceived, (payload, participant) => {
      try {
        const m = JSON.parse(new TextDecoder().decode(payload)) as RoomMessage;
        // Chaque participant n'annonce que l'état de sa propre image : l'identité vient du serveur de diffusion.
        if (m.t === 'net' && participant) { const level = (m as { level?: unknown }).level; if (isLevel(level)) setPeerNet(c => c[participant.identity] === level ? c : { ...c, [participant.identity]: level }); return; }
        msg.current?.(m, participant?.identity);
      } catch { /* ignore malformed */ }
    });
    try { await r.connect(url, token, { autoSubscribe: true }); }
    catch (e) { if (room.current === r) { room.current = null; await r.disconnect(!preserveTracks).catch(() => undefined); setDropReason(7); setState('disconnected'); } throw e; }
    if (room.current !== r) { await r.disconnect(!preserveTracks).catch(() => undefined); throw new Error('Connexion annulée.'); }
    setState('connected'); setAudioBlocked(!r.canPlaybackAudio); await refresh();
    return r;
  }, [disconnect, refresh, preserveTracks]);

  const send = useCallback(async (m: RoomMessage) => {
    const r = room.current; if (!r || !r.localParticipant.permissions?.canPublishData) return false;
    await r.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(m)), { reliable: false, topic: 'panu' }).catch(() => undefined); return true;
  }, []);
  /** Hôte : image du canvas en trois couches (270p, 540p, 720p) ; le serveur donne à chaque spectateur celle que son réseau supporte. */
  const publish = useCallback(async (track: MediaStreamTrack, kind: 'camera' | 'mic') => {
    const r = room.current; if (!r) throw new Error('Salle non connectée.');
    const { Track, VideoPreset } = await import('livekit-client');
    if (kind === 'camera') {
      try { track.contentHint = 'motion'; } catch { /* facultatif */ }
      await r.localParticipant.publishTrack(track, { source: Track.Source.Camera, simulcast: true, degradationPreference: 'balanced', videoEncoding: { maxBitrate: LIVE_TOP.bitrate, maxFramerate: LIVE_TOP.fps }, videoSimulcastLayers: [new VideoPreset(LIVE_LAYERS.low[0], LIVE_LAYERS.low[1], LIVE_LAYERS.low[2], LIVE_LAYERS.low[3], 'low'), new VideoPreset(LIVE_LAYERS.medium[0], LIVE_LAYERS.medium[1], LIVE_LAYERS.medium[2], LIVE_LAYERS.medium[3])] });
      await applyPlan(true);
    } else await r.localParticipant.publishTrack(track, { source: Track.Source.Microphone });
    void refresh();
  }, [refresh, applyPlan]);
  const replace = useCallback(async (track: MediaStreamTrack, kind: 'camera' | 'mic') => {
    const r = room.current; if (!r) return;
    const { Track } = await import('livekit-client');
    const pub = r.localParticipant.getTrackPublication(kind === 'camera' ? Track.Source.Camera : Track.Source.Microphone);
    if (pub?.track) { if (pub.track.mediaStreamTrack !== track) await (pub.track as LocalTrack).replaceTrack(track, { userProvidedTrack: true }); } else await publish(track, kind);
  }, [publish]);
  const setMuted = useCallback(async (kind: 'camera' | 'mic', muted: boolean) => {
    const r = room.current; if (!r) return;
    want.current = { ...want.current, [kind]: !muted };
    const { Track } = await import('livekit-client');
    const pub = r.localParticipant.getTrackPublication(kind === 'camera' ? Track.Source.Camera : Track.Source.Microphone);
    const t = pub?.track as LocalTrack | undefined;
    // L'image reste suspendue tant que le réseau ne la supporte pas ; elle reviendra seule.
    const effective = muted || (kind === 'camera' && !livePublishPlan(modeRef.current, netRef.current).video);
    if (t) await muteTrack(t, effective);
    else if (!effective) {
      if (kind === 'camera') await r.localParticipant.setCameraEnabled(true);
      else await r.localParticipant.setMicrophoneEnabled(true);
    }
    void refresh();
  }, [refresh, muteTrack]);
  const enableDevices = useCallback(async () => {
    const r = room.current; if (!r) throw new Error('Salle non connectée.');
    want.current = { camera: true, mic: true };
    // Le micro d'abord : la voix de l'invité passe même si la caméra tarde ou échoue.
    await r.localParticipant.setMicrophoneEnabled(true, { echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    await r.localParticipant.setCameraEnabled(true, { facingMode: 'user', resolution: { width: 640, height: 480, frameRate: 20 } });
    await applyPlan(true);
    void refresh();
  }, [refresh, applyPlan]);
  const disableDevices = useCallback(async () => {
    const r = room.current; if (!r) return;
    await r.localParticipant.setCameraEnabled(false).catch(() => undefined); await r.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
    for (const p of r.localParticipant.trackPublications.values()) if (p.track) await r.localParticipant.unpublishTrack(p.track as LocalTrack).catch(() => undefined);
    void refresh();
  }, [refresh]);
  const startAudio = useCallback(async () => { await room.current?.startAudio().catch(() => undefined); setAudioBlocked(!(room.current?.canPlaybackAudio ?? true)); }, []);

  // Réception : l'économie de données choisie par le membre coupe l'image ; sinon la couche suit l'état du réseau.
  useEffect(() => {
    const r = room.current; if (!r || state !== 'connected') return;
    const plan = liveSubscribePlan(mode, net);
    void import('livekit-client').then(({ VideoQuality }) => {
      const quality = plan.layer === 'low' ? VideoQuality.LOW : plan.layer === 'medium' ? VideoQuality.MEDIUM : VideoQuality.HIGH;
      for (const p of r.remoteParticipants.values()) for (const publication of p.videoTrackPublications.values()) {
        if (publication.isDesired !== plan.video) publication.setSubscribed(plan.video);
        if (plan.video) publication.setVideoQuality(quality);
      }
    });
  }, [mode, net, state, tiles]);

  // Changement de qualité par l'hôte : réglage des couches en place, sans couper ni republier les pistes.
  useEffect(() => { if (state === 'connected') void applyPlan(true); }, [mode, state, applyPlan]);

  // Surveillance de la liaison toutes les 2 s pendant le direct.
  useEffect(() => {
    if (state !== 'connected') return; const r = room.current; if (!r) return;
    let stopped = false, busy = false, ticks = 0; const since = Date.now();
    const timer = setInterval(async () => {
      if (busy || stopped) return; busy = true; ticks += 1;
      try {
        const { Track } = await import('livekit-client');
        const lp = r.localParticipant;
        if (Date.now() - since >= LIVE_NET_GRACE_MS) {
          const sample = await readNetSample(r, [Track.Source.Microphone, Track.Source.Camera].map(s => (lp.getTrackPublication(s)?.track as LocalTrack | undefined)?.sender));
          if (stopped) return;
          const next = nextNetState(netState.current, sample); netState.current = next;
          if (next.level !== netRef.current) { netRef.current = next.level; setNet(next.level); await applyPlan(true); void send({ t: 'net', level: next.level }); }
        }
        await applyPlan();
        // Rappel pour les personnes arrivées entre-temps.
        if (netRef.current !== 'full' && ticks % 5 === 0 && lp.trackPublications.size) void send({ t: 'net', level: netRef.current });
      } finally { busy = false; }
    }, LIVE_NET_SAMPLE_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [state, applyPlan, send]);

  useEffect(() => () => { void room.current?.disconnect(); room.current = null; }, []);
  return { room, tiles, state, audioBlocked, net, peerNet, speaker, dropReason, connect, disconnect, send, publish, replace, setMuted, enableDevices, disableDevices, startAudio, refresh };
}
export type LiveRoom = ReturnType<typeof useLiveRoom>;
