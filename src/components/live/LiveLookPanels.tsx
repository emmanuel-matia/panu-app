import { useState } from 'react';
import { Ban, ImagePlus, RotateCcw, Wand2 } from 'lucide-react';
import { canvasFilter, clampForce, DEFAULT_FORCE, DEFAULT_LOOK, EFFECT_OPTIONS, MAKEUP_OPTIONS, PANU_BACKDROPS, type LiveLook, type LookForce } from '@/lib/live-effects';

type Props = { look: LiveLook; setLook: (l: LiveLook) => void };
const tabClass = (on: boolean) => 'shrink-0 border-b-2 px-1 pb-2 text-sm font-semibold ' + (on ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground');
const shell = 'rounded-t-3xl border-t border-border bg-background/90 px-3 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 text-foreground backdrop-blur-xl';

function Thumb({ on, label, onClick, children, round = false }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode; round?: boolean }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className="flex w-16 shrink-0 flex-col items-center gap-1 text-[11px]">
    <span className={'grid size-16 place-items-center overflow-hidden bg-muted text-2xl ' + (round ? 'rounded-full ' : 'rounded-xl ') + (on ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : '')}>{children}</span>
    <span className={on ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</span>
  </button>;
}
/** Aperçu réel : la photo instantanée de la caméra avec le réglage appliqué. */
function Preview({ snapshot, look }: { snapshot: string | null; look: LiveLook }) {
  const filter = canvasFilter(look);
  return snapshot ? <img src={snapshot} alt="" className="size-full object-cover" style={{ filter }} /> : <span className="size-full bg-brand" style={{ filter }} />;
}

type BeautyTab = 'optimiser' | 'beaute' | 'maquillage' | 'filtres';
const BEAUTY_TABS: { id: BeautyTab; label: string }[] = [{ id: 'optimiser', label: 'Optimiser' }, { id: 'beaute', label: 'Beauté' }, { id: 'maquillage', label: 'Maquillage' }, { id: 'filtres', label: 'Filtres' }];

/** Embellir : Optimiser, Beauté, Maquillage et Filtres, avec vignettes et curseur d'intensité appliqué en direct. */
export function BeautyPanel({ look, setLook, snapshot, note }: Props & { snapshot: string | null; note: string }) {
  const [tab, setTab] = useState<BeautyTab>('optimiser');
  const forceKey: keyof LookForce = tab === 'filtres' ? 'filtre' : tab;
  const active = tab === 'optimiser' ? look.optimiser : tab === 'beaute' ? look.beaute !== 'aucun' : tab === 'maquillage' ? look.maquillage !== 'aucun' : look.filtre !== 'normal';
  const value = look.force[forceKey];
  const base: LiveLook = { ...DEFAULT_LOOK, force: look.force };
  return <div>
    <div className="px-5 pb-3 text-on-media">
      {active ? <label className="live-text-shadow block text-center text-sm font-semibold"><span className="tabular-nums">{value}</span>
        <input type="range" min={0} max={100} step={1} value={value} aria-label="Intensité" className="live-look-range mt-1 block" onChange={e => setLook({ ...look, force: { ...look.force, [forceKey]: clampForce(Number(e.target.value)) } })} /></label> : null}
      {note ? <p role="status" className="live-text-shadow mt-1 text-center text-xs">{note}</p> : null}
    </div>
    <div className={shell}>
      <div className="mb-3 flex items-center gap-4 overflow-x-auto" role="tablist">
        {BEAUTY_TABS.map(t => <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => setTab(t.id)} className={tabClass(t.id === tab)}>{t.id === 'optimiser' ? <Wand2 className="mr-1 inline size-4" /> : null}{t.label}</button>)}
        <span className="flex-1" />
        <button type="button" aria-label="Réinitialiser l’embellissement" className="mb-2 shrink-0 text-muted-foreground" onClick={() => setLook({ ...look, optimiser: false, beaute: 'aucun', maquillage: 'aucun', filtre: 'normal', force: DEFAULT_FORCE })}><RotateCcw className="size-5" /></button>
      </div>
      <div className="flex gap-3 overflow-x-auto p-1" role="tabpanel">
        {tab === 'optimiser' ? <>
          <Thumb on={!look.optimiser} label="Original" onClick={() => setLook({ ...look, optimiser: false })}><Preview snapshot={snapshot} look={base} /></Thumb>
          <Thumb on={look.optimiser} label="Optimisé" onClick={() => setLook({ ...look, optimiser: true })}><Preview snapshot={snapshot} look={{ ...base, optimiser: true }} /></Thumb>
        </> : null}
        {tab === 'beaute' ? EFFECT_OPTIONS.beaute.map(o => <Thumb key={o.id} round on={look.beaute === o.id} label={o.label} onClick={() => setLook({ ...look, beaute: o.id })}>{o.id === 'aucun' ? <Ban className="size-6 text-muted-foreground" /> : <Preview snapshot={snapshot} look={{ ...base, beaute: o.id }} />}</Thumb>) : null}
        {tab === 'maquillage' ? MAKEUP_OPTIONS.map(o => <Thumb key={o.id} round on={look.maquillage === o.id} label={o.label} onClick={() => setLook({ ...look, maquillage: o.id })}>{o.id === 'aucun' ? <Ban className="size-6 text-muted-foreground" /> : <span className="size-full" style={{ background: `radial-gradient(circle at 50% 60%, ${o.lips} 0 38%, ${o.cheeks} 39% 100%)` }} />}</Thumb>) : null}
        {tab === 'filtres' ? EFFECT_OPTIONS.filtres.map(o => <Thumb key={o.id} on={look.filtre === o.id} label={o.label} onClick={() => setLook({ ...look, filtre: o.id })}><Preview snapshot={snapshot} look={{ ...base, filtre: o.id }} /></Thumb>) : null}
      </div>
    </div>
  </div>;
}

const EFFECT_ICONS: Record<string, string> = { flou: '🌫️', cinema: '🎬', coeurs: '💖', etoiles: '✨', vignette: '🔲', halo: '💜', 'flou-fond': '🫧' };
/** Effets et arrière-plans, en grille de vignettes. */
export function EffectsPanel({ look, setLook, onPhoto, note }: Props & { onPhoto: (f: File | undefined) => void; note: string }) {
  const [tab, setTab] = useState<'effets' | 'fond'>('effets'); const key = tab === 'effets' ? 'effet' : 'fond';
  return <div className={shell}>
    <div className="mb-3 flex items-center gap-4" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'effets'} onClick={() => setTab('effets')} className={tabClass(tab === 'effets')}>Effets</button>
      <button type="button" role="tab" aria-selected={tab === 'fond'} onClick={() => setTab('fond')} className={tabClass(tab === 'fond')}>Arrière-plan</button>
      <span className="flex-1" />
      <button type="button" aria-label="Retirer les effets" className="mb-2 shrink-0 text-muted-foreground" onClick={() => setLook({ ...look, effet: 'aucun', fond: 'aucun' })}><Ban className="size-5" /></button>
    </div>
    <div className="grid max-h-56 grid-cols-4 justify-items-center gap-x-2 gap-y-3 overflow-y-auto p-1 sm:grid-cols-5" role="tabpanel">
      {EFFECT_OPTIONS[tab].map(o => {
        const on = look[key] === o.id; const backdrop = PANU_BACKDROPS[o.id];
        if (o.id === 'photo') return <label key={o.id} className="flex w-16 cursor-pointer flex-col items-center gap-1 text-[11px]"><span className={'grid size-16 place-items-center rounded-xl bg-muted ' + (on ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : '')}><ImagePlus className="size-6" /></span><span className={on ? 'font-semibold' : 'text-muted-foreground'}>{o.label}</span><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Importer une photo d’arrière-plan" onChange={e => onPhoto(e.target.files?.[0])} /></label>;
        return <Thumb key={o.id} on={on} label={o.label} onClick={() => setLook({ ...look, [key]: o.id })}>{o.id === 'aucun' ? <Ban className="size-6 text-muted-foreground" /> : backdrop ? <span className="size-full" style={{ background: `linear-gradient(135deg, ${backdrop[0]}, ${backdrop[1]} 55%, ${backdrop[2]})` }} /> : EFFECT_ICONS[o.id]}</Thumb>;
      })}
    </div>
    {note ? <p role="status" className="mt-2 text-xs text-muted-foreground">{note}</p> : null}
  </div>;
}
