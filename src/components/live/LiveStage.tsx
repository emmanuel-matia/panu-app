import { Link } from '@tanstack/react-router';
import { MicOff, Pin, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RoomTile } from '@/hooks/useLiveRoom';
import type { useLiveExperience } from '@/hooks/useLiveExperience';
import { liveGrid } from '@/lib/live-experience-rules';
import { RoomVideo } from './RoomTrack';
type Experience = ReturnType<typeof useLiveExperience>;
type Person = NonNullable<Experience['data']>['people'][number];

/** Scène plein écran : seul, l'hôte occupe tout l'écran ; avec des invités, grille compacte ou vignettes sur le côté. */
export function LiveStage({ experience, tiles, hostId, hostPreview, host = false }: { experience: Experience; tiles: RoomTile[]; hostId: string; hostPreview?: React.ReactNode; host?: boolean }) {
  const people = experience.data?.people ?? [];
  const mode = experience.data?.layout ?? 'auto'; const grid = liveGrid(people.length, mode);
  const solo = people.length <= 1; const focused = grid.focus && !solo;
  const focus = people.find(p => p.id === experience.data?.focusId) ?? people.find(p => p.id === hostId);
  const ordered = focused && focus ? [focus, ...people.filter(p => p.id !== focus.id)] : people;
  const seat = (person: Person, small: boolean) => {
    const tile = tiles.find(t => t.identity === person.id); const camera = tile?.camOn ?? false;
    return <div key={person.id} className="live-participant">
      {person.id === hostId && hostPreview ? hostPreview : tile?.video && camera ? <RoomVideo track={tile.video} mirror={tile.isLocal} /> : <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface">{person.avatarUrl ? <img src={person.avatarUrl} alt={person.name} className={(small ? 'size-10' : 'size-20') + ' rounded-full object-cover'} /> : <UserRound className={(small ? 'size-8' : 'size-14') + ' text-muted-foreground'} />}{small ? null : <span className="text-xs text-muted-foreground">{!tile || person.status === 'accepted' ? 'Connexion…' : 'Caméra désactivée'}</span>}</div>}
      {solo ? null : <>
        {person.host ? <span className="live-seat-host">Hôte</span> : null}
        {host && mode === 'focus' && focus?.id !== person.id ? <Button variant="ghost" size="icon" title={'Mettre ' + person.name + ' en focus'} aria-label={'Mettre ' + person.name + ' en focus'} className="absolute right-0 top-0 size-7 text-on-media" onClick={() => void experience.changeLayout('focus', person.id)}><Pin className="size-3.5" /></Button> : null}
        {focused && !small ? null : <Link to="/@{$username}" params={{ username: person.username }} target="_blank" className="live-seat-name"><span className="truncate">{person.name || '@' + person.username}</span>{tile?.micOn ? null : <MicOff className="size-3 shrink-0" aria-label="Micro coupé" />}</Link>}
      </>}
    </div>;
  };
  return <section aria-label="Participants du LIVE" className={'live-stage ' + (people.length > 4 ? 'live-stage-dense ' : '') + (solo ? 'live-stage-solo' : focused ? 'live-stage-focus' : 'live-stage-grid')} style={{ '--live-cols': grid.columns } as React.CSSProperties}>
    {focused ? <>{ordered[0] ? seat(ordered[0], false) : null}<div className="live-stage-rail">{ordered.slice(1).map(p => seat(p, true))}</div></> : ordered.map(p => seat(p, false))}
  </section>;
}
export function LiveLayoutControl({ experience }: { experience: Experience }) {
  return <div className="flex gap-1" role="group" aria-label="Disposition du panel">{(['auto', 'grid', 'focus'] as const).map(mode => <Button key={mode} size="sm" variant={experience.data?.layout === mode ? 'default' : 'outline'} onClick={() => void experience.changeLayout(mode)}>{({ auto: 'Auto', grid: 'Grille', focus: 'Côté' })[mode]}</Button>)}</div>;
}
export function LiveHearts({ experience }: { experience: Experience }) {
  return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">{experience.hearts.map(h => <span key={h.id} className="live-floating-heart text-live-rose" style={{ left: h.x + '%', top: h.y + '%' }}>♥</span>)}</div>;
}
