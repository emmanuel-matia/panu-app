import { Link } from '@tanstack/react-router';
import { Mic, MicOff, Video, VideoOff, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RoomTile } from '@/hooks/useLiveRoom';
import type { useLiveExperience } from '@/hooks/useLiveExperience';
import { liveGrid } from '@/lib/live-experience-rules';
import { RoomVideo } from './RoomTrack';
type Experience = ReturnType<typeof useLiveExperience>;
export function LiveStage({ experience, tiles, hostId, hostPreview, host = false }: { experience: Experience; tiles: RoomTile[]; hostId: string; hostPreview?: React.ReactNode; host?: boolean }) {
  const people = experience.data?.people ?? [];
  const mode = experience.data?.layout ?? 'auto'; const grid = liveGrid(people.length, mode);
  const focus = people.find(p => p.id === experience.data?.focusId) ?? people.find(p => p.id === hostId);
  const ordered = grid.focus && focus ? [focus, ...people.filter(p => p.id !== focus.id)] : people;
  return <section aria-label="Participants du LIVE" className={'live-stage ' + (people.length>4?'live-stage-dense ':'') + (grid.focus && people.length > 1 ? 'live-stage-focus' : 'live-stage-grid')} style={{ '--live-cols': grid.columns, '--live-rows': grid.rows, '--live-guests':Math.max(1,people.length-1) } as React.CSSProperties}>
    {ordered.map(person => {
      const tile = tiles.find(t => t.identity === person.id); const camera = tile?.camOn ?? false;
      return <div key={person.id} className={'live-participant ' + (person.host ? 'live-participant-host' : '')}>
        {person.id === hostId && hostPreview ? hostPreview : tile?.video && camera ? <RoomVideo track={tile.video} mirror={tile.isLocal} /> : <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface">{person.avatarUrl ? <img src={person.avatarUrl} alt={person.name} className="size-16 rounded-full object-cover" /> : <UserRound className="size-12 text-muted-foreground" />}<span className="text-xs text-muted-foreground">{person.status === 'accepted' ? 'Connexion…' : 'Caméra désactivée'}</span></div>}
        <span className="absolute left-2 top-2 rounded bg-media-scrim px-2 py-1 text-[10px] text-on-media">{person.host ? 'Hôte' : 'Invité'} · {tile ? 'Connecté' : 'Connexion…'}</span>
        {host && mode === 'focus' ? <Button variant="ghost" size="icon" title={'Mettre ' + person.name + ' en focus'} aria-label={'Mettre ' + person.name + ' en focus'} className="absolute right-1 top-1 text-on-media" onClick={() => void experience.changeLayout('focus', person.id)}><UserRound className="size-4" /></Button> : null}
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-media-scrim p-2 text-on-media"><Link to="/@{$username}" params={{ username: person.username }} target="_blank" className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">@{person.username}</span><span className="block text-[10px] opacity-80">{person.followers.toLocaleString('fr-FR')} abonnés</span></Link>{tile?.micOn ? <Mic className="size-3 shrink-0" aria-label="Micro actif" /> : <MicOff className="size-3 shrink-0" aria-label="Micro coupé" />}{camera ? <Video className="size-3 shrink-0" aria-label="Caméra active" /> : <VideoOff className="size-3 shrink-0" aria-label="Caméra coupée" />}</div>
      </div>;
    })}
  </section>;
}
export function LiveLayoutControl({ experience }: { experience: Experience }) {
  return <div className="flex gap-1" role="group" aria-label="Disposition du panel">{(['auto', 'grid', 'focus'] as const).map(mode => <Button key={mode} size="sm" variant={experience.data?.layout === mode ? 'default' : 'outline'} onClick={() => void experience.changeLayout(mode)}>{({ auto: 'Auto', grid: 'Grille', focus: 'Focus' })[mode]}</Button>)}</div>;
}
export function LiveHearts({ experience }: { experience: Experience }) {
  return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">{experience.hearts.map(h => <span key={h.id} className="live-floating-heart text-live-rose" style={{ left: h.x + '%', top: h.y + '%' }}>♥</span>)}</div>;
}