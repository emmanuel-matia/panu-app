import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room, Participant, Track, LocalTrack } from 'livekit-client';
import { useDataMode } from './useDataMode';
import { liveNetwork } from '@/lib/live-experience-rules';
import type { DataMode } from '@/lib/prefs';

export type RoomTile = { identity: string; name: string; isLocal: boolean; video: Track | null; audio: Track | null; camOn: boolean; micOn: boolean };
export type RoomState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type RoomMessage = { t: 'heart' } | { t: 'gift'; id: string; giftId: string; sender: string; coinsSpent?: string } | { t: string; [k: string]: unknown };

/** One LiveKit room per call/live. livekit-client is loaded in the browser only. */
export function useLiveRoom(onMessage?: (m: RoomMessage, from: string | undefined) => void, options?: { preserveTracks?: boolean; quality?: DataMode }) {
  const { mode: preferredMode } = useDataMode(); const mode = options?.quality ?? preferredMode; const policy = useRef(liveNetwork(mode)); policy.current = liveNetwork(mode);
  const preserveTracks = options?.preserveTracks ?? false;
  const room = useRef<Room | null>(null);
  const msg = useRef(onMessage); msg.current = onMessage;
  const [tiles, setTiles] = useState<RoomTile[]>([]);
  const [state, setState] = useState<RoomState>('idle');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [qualityError, setQualityError] = useState('');
  const previousQuality = useRef(mode);

  const refresh = useCallback(async () => {
    const r = room.current; if (!r) { setTiles([]); return; }
    const { Track } = await import('livekit-client');
    const tile = (p: Participant, isLocal: boolean): RoomTile => {
      const v = p.getTrackPublication(Track.Source.Camera), a = p.getTrackPublication(Track.Source.Microphone);
      return { identity: p.identity, name: p.name || 'Membre PANU', isLocal, video: v?.track && !v.isMuted ? v.track : null, audio: a?.track && !a.isMuted ? a.track : null, camOn: Boolean(v && !v.isMuted), micOn: Boolean(a && !a.isMuted) };
    };
    setTiles([tile(r.localParticipant, true), ...Array.from(r.remoteParticipants.values()).map(p => tile(p, false))]);
  }, []);

  const disconnect = useCallback(async () => { const r = room.current; room.current = null; setTiles([]); setState('idle'); if (r) await r.disconnect(!preserveTracks).catch(() => undefined); }, [preserveTracks]);

  const connect = useCallback(async (url: string, token: string) => {
    await disconnect(); setState('connecting');
    const { Room, RoomEvent } = await import('livekit-client');
    const r = new Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true, publishDefaults: { stopMicTrackOnMute: !preserveTracks } });
    room.current = r;
    const up = () => { if (room.current === r) void refresh(); };
    for (const ev of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ParticipantPermissionsChanged]) r.on(ev, up);
    r.on(RoomEvent.Reconnecting, () => setState('reconnecting'));
    r.on(RoomEvent.Reconnected, () => { setState('connected'); up(); });
    r.on(RoomEvent.Disconnected, () => { if (room.current === r) setState('disconnected'); });
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!r.canPlaybackAudio));
    r.on(RoomEvent.ParticipantConnected, p => { msg.current?.({ t: 'presence', event: 'joined', identity: p.identity, name: p.name }, undefined); });
    r.on(RoomEvent.ParticipantDisconnected, p => { msg.current?.({ t: 'presence', event: 'left', identity: p.identity, name: p.name }, undefined); });
    r.on(RoomEvent.DataReceived, (payload, participant) => { try { msg.current?.(JSON.parse(new TextDecoder().decode(payload)) as RoomMessage, participant?.identity); } catch { /* ignore malformed */ } });
    await r.connect(url, token, { autoSubscribe: true });
    setState('connected'); setAudioBlocked(!r.canPlaybackAudio); await refresh();
    return r;
  }, [disconnect, refresh, preserveTracks]);

  const send = useCallback(async (m: RoomMessage) => {
    const r = room.current; if (!r || !r.localParticipant.permissions?.canPublishData) return false;
    await r.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(m)), { reliable: false, topic: 'panu' }).catch(() => undefined); return true;
  }, []);
  const publish = useCallback(async (track: MediaStreamTrack, kind: 'camera' | 'mic') => {
    const r = room.current; if (!r) throw new Error('Salle non connectée.');
    const { Track } = await import('livekit-client');
    await r.localParticipant.publishTrack(track, { source: kind === 'camera' ? Track.Source.Camera : Track.Source.Microphone, ...(kind === 'camera' ? { videoEncoding: { maxBitrate: policy.current.bitrate, maxFramerate: policy.current.fps }, simulcast: true } : {}) });
    void refresh();
  }, [refresh]);
  const replace = useCallback(async (track: MediaStreamTrack, kind: 'camera' | 'mic') => {
    const r = room.current; if (!r) return;
    const { Track } = await import('livekit-client');
    const pub = r.localParticipant.getTrackPublication(kind === 'camera' ? Track.Source.Camera : Track.Source.Microphone);
    if (pub?.track) await (pub.track as LocalTrack).replaceTrack(track, { userProvidedTrack: true }); else await publish(track, kind);
  }, [publish]);
  const setMuted = useCallback(async (kind: 'camera' | 'mic', muted: boolean) => {
    const r = room.current; if (!r) return;
    const { Track } = await import('livekit-client');
    const pub = r.localParticipant.getTrackPublication(kind === 'camera' ? Track.Source.Camera : Track.Source.Microphone);
    const t = pub?.track as LocalTrack | undefined;
    if (t) {
      if (muted) { t.mediaStreamTrack.enabled = false; await t.mute(); }
      else { await t.unmute(); t.mediaStreamTrack.enabled = true; }
    } else if (!muted) {
      if (kind === 'camera') await r.localParticipant.setCameraEnabled(true);
      else await r.localParticipant.setMicrophoneEnabled(true);
    }
    void refresh();
  }, [refresh]);
  const enableDevices = useCallback(async () => {
    const r = room.current; if (!r) throw new Error('Salle non connectée.');
    await r.localParticipant.setCameraEnabled(true, { facingMode: 'user', resolution: { width: 640, height: 480 } });
    await r.localParticipant.setMicrophoneEnabled(true, { echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    void refresh();
  }, [refresh]);
  const disableDevices = useCallback(async () => {
    const r = room.current; if (!r) return;
    await r.localParticipant.setCameraEnabled(false).catch(() => undefined); await r.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
    for (const p of r.localParticipant.trackPublications.values()) if (p.track) await r.localParticipant.unpublishTrack(p.track as LocalTrack).catch(() => undefined);
    void refresh();
  }, [refresh]);
  const startAudio = useCallback(async () => { await room.current?.startAudio().catch(() => undefined); setAudioBlocked(!(room.current?.canPlaybackAudio ?? true)); }, []);

  useEffect(() => {
    const r = room.current; if (!r || state !== 'connected') return;
    void import('livekit-client').then(({ VideoQuality, LocalVideoTrack }) => {
      for (const p of r.remoteParticipants.values()) for (const publication of p.videoTrackPublications.values()) {
        publication.setSubscribed(policy.current.video);
        if (policy.current.video) publication.setVideoQuality(mode === 'balanced' ? VideoQuality.LOW : VideoQuality.HIGH);
      }
      for (const publication of r.localParticipant.videoTrackPublications.values()) {
        const track = publication.track;
        if (track instanceof LocalVideoTrack) track.setPublishingQuality(mode === 'high' ? VideoQuality.HIGH : VideoQuality.LOW);
      }
    });
  }, [mode, state, tiles.length]);

  useEffect(() => {
    const changed=previousQuality.current!==mode;previousQuality.current=mode;
    const r=room.current;if(!changed||!preserveTracks||!r||state!=='connected')return;
    setQualityError('');
    void r.localParticipant.republishAllTracks({videoEncoding:{maxBitrate:policy.current.bitrate,maxFramerate:policy.current.fps},simulcast:true},false).then(()=>refresh()).catch(()=>setQualityError('Qualité non appliquée. Réessayez ou reconnectez le direct.'));
  }, [mode, preserveTracks, state, refresh]);

  useEffect(() => () => { void room.current?.disconnect(); room.current = null; }, []);
  return { room, tiles, state, audioBlocked, qualityError, connect, disconnect, send, publish, replace, setMuted, enableDevices, disableDevices, startAudio, refresh };
}
export type LiveRoom = ReturnType<typeof useLiveRoom>;
