import { useEffect, useRef } from 'react';
import { MicOff } from 'lucide-react';
import type { Track } from 'livekit-client';
import type { RoomTile } from '@/hooks/useLiveRoom';

export function RoomVideo({ track, mirror = false, className = '' }: { track: Track; mirror?: boolean; className?: string }) {
  const el = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = el.current; if (!v) return; track.attach(v); return () => { track.detach(v); }; }, [track]);
  return <video ref={el} autoPlay playsInline muted className={'h-full w-full object-cover ' + className} style={mirror ? { transform: 'scaleX(-1)' } : undefined} />;
}
/** Remote audio for everyone in the room; local audio is never played back. */
export function RoomAudio({ tiles, muted }: { tiles: RoomTile[]; muted: boolean }) {
  return <>{tiles.filter(t => !t.isLocal && t.audio).map(t => <AudioEl key={t.identity} track={t.audio!} muted={muted} />)}</>;
}
function AudioEl({ track, muted }: { track: Track; muted: boolean }) {
  const el = useRef<HTMLAudioElement>(null);
  useEffect(() => { const a = el.current; if (!a) return; track.attach(a); return () => { track.detach(a); }; }, [track]);
  return <audio ref={el} autoPlay muted={muted} />;
}
export function GuestTile({ tile, label, host = false, avatarUrl }: { tile: RoomTile; label?: string | undefined; host?: boolean; avatarUrl?: string | null | undefined }) {
  return <div className="relative min-h-0 overflow-hidden rounded-xl bg-media-scrim">
    {tile.video && tile.camOn ? <RoomVideo track={tile.video} mirror={tile.isLocal} /> : avatarUrl ? <span className="absolute inset-0 grid place-items-center"><img src={avatarUrl} alt="" className="size-16 rounded-full object-cover" /><span className="sr-only">Caméra désactivée</span></span> : <span className="absolute inset-0 grid place-items-center text-2xl font-bold text-on-media">{tile.name[0]?.toUpperCase() ?? 'P'}</span>}
    {host ? <span className="absolute left-1.5 top-1.5 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">Hôte</span> : null}
    <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 truncate bg-media-scrim px-2 py-1 text-xs text-on-media"><span className="min-w-0 flex-1 truncate">{label ?? tile.name}</span>{tile.micOn ? null : <MicOff className="size-3 shrink-0" aria-label="Micro coupé" />}</span>
  </div>;
}
