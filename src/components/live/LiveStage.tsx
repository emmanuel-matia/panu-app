import { Link } from '@tanstack/react-router';
import { MicOff, Pin, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RoomTile } from '@/hooks/useLiveRoom';
import type { useLiveExperience } from '@/hooks/useLiveExperience';
import { liveGrid } from '@/lib/live-experience-rules';
import type { LiveNetLevel } from '@/lib/live-network-rules';
import { RoomVideo } from './RoomTrack';
type Experience = ReturnType<typeof useLiveExperience>;
type Person = NonNullable<Experience['data']>['people'][number];

/**
 * Scène plein écran : seul, l'hôte occupe tout l'écran ; avec des invités, grille compacte ou un participant
 * au premier plan et les autres en vignettes. Premier plan = participant choisi par l'hôte, sinon (mode
 * « Intervenant ») la personne qui parle, sinon l'hôte. Chaque participant n'est dessiné qu'une fois.
 */
export function LiveStage({ experience, tiles, hostId, hostPreview, host = false, speakerId = null, levels }: { experience: Experience; tiles: RoomTile[]; hostId: string; hostPreview?: React.ReactNode; host?: boolean; speakerId?: string | null; levels?: Record<string, LiveNetLevel> }) {
  const people = (experience.data?.people ?? []).filter((p, i, all) => all.findIndex(o => o.id === p.id) === i);
  const mode = experience.data?.layout ?? 'auto'; const grid = liveGrid(people.length, mode);
  const solo = people.length <= 1; const focused = grid.focus && !solo;
  const pinned = people.find(p => p.id === experience.data?.focusId);
  const speaking = mode === 'focus' && !pinned ? people.find(p => p.id === speakerId) : undefined;
  const focus = pinned ?? speaking ?? people.find(p => p.id === hostId);
  const ordered = focused && focus ? [focus, ...people.filter(p => p.id !== focus.id)] : people;
  const seat = (person: Person, small: boolean) => {
    const tile = tiles.find(t => t.identity === person.id); const camera = tile?.camOn ?? false;
    return <div key={person.id} className="live-participant">
      {person.id === hostId && hostPreview ? hostPreview : tile?.video && camera ? <RoomVideo track={tile.video} mirror={tile.isLocal} /> : <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface">{person.avatarUrl ? <img src={person.avatarUrl} alt={person.name} className={(small ? 'size-10' : 'size-20') + ' rounded-full object-cover'} /> : <UserRound className={(small ? 'size-8' : 'size-14') + ' text-muted-foreground'} />}{small ? null : <span className="text-xs text-muted-foreground">{!tile || person.status === 'accepted' ? 'Connexion…' : levels?.[person.id] === 'audio' ? 'Connexion faible · son seul' : 'Caméra désactivée'}</span>}</div>}
      {solo ? null : <>
        {person.host ? <span className="live-seat-host">Hôte</span> : null}
        {host && (!focused || focus?.id !== person.id) ? <Button variant="ghost" size="icon" title={'Mettre ' + person.name + ' au premier plan'} aria-label={'Mettre ' + person.name + ' au premier plan'} className="absolute right-0 top-0 size-7 text-on-media" onClick={() => void experience.changeLayout('focus', person.id)}><Pin className="size-3.5" /></Button> : null}
        {focused && !small ? null : <Link to="/@{$username}" params={{ username: person.username }} target="_blank" className="live-seat-name"><span className="truncate">{person.name || '@' + person.username}</span>{tile?.micOn ? null : <MicOff className="size-3 shrink-0" aria-label="Micro coupé" />}</Link>}
      </>}
    </div>;
  };
  return <section aria-label="Participants du LIVE" className={'live-stage ' + (people.length > 4 ? 'live-stage-dense ' : '') + (solo ? 'live-stage-solo' : focused ? 'live-stage-focus' : 'live-stage-grid')} style={{ '--live-cols': grid.columns } as React.CSSProperties}>
    {focused ? <>{ordered[0] ? seat(ordered[0], false) : null}<div className="live-stage-rail">{ordered.slice(1).map(p => seat(p, true))}</div></> : ordered.map(p => seat(p, false))}
  </section>;
}
export function LiveLayoutControl({ experience }: { experience: Experience }) {
  const layout = experience.data?.layout; const pinned = experience.data?.people.find(p => p.id === experience.data?.focusId);
  const current = (mode: 'auto' | 'grid' | 'focus') => layout === mode && (mode !== 'focus' || !pinned);
  return <div className="space-y-2"><div className="flex flex-wrap gap-1" role="group" aria-label="Disposition du panel">{(['auto', 'grid', 'focus'] as const).map(mode => <Button key={mode} size="sm" variant={current(mode) ? 'default' : 'outline'} aria-pressed={current(mode)} onClick={() => void experience.changeLayout(mode)}>{({ auto: 'Auto', grid: 'Grille', focus: 'Intervenant' })[mode]}</Button>)}</div>
    {layout === 'focus' && pinned ? <p className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 truncate">Au premier plan : <b>{pinned.name || '@' + pinned.username}</b></span><Button size="sm" variant="outline" onClick={() => void experience.changeLayout('grid')}>Revenir à la grille</Button></p> : <p className="text-xs text-muted-foreground">« Intervenant » met au premier plan la personne qui parle. Touchez l’épingle d’un participant pour le choisir vous-même.</p>}</div>;
}
export function LiveHearts({ experience }: { experience: Experience }) {
  return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden="true">{experience.hearts.map(h => <span key={h.id} className="live-floating-heart text-live-rose" style={{ left: h.x + '%', top: h.y + '%' }}>♥</span>)}</div>;
}
