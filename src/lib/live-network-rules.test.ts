import { describe, it, expect } from 'vitest';
import { LIVE_NET_START, gradeNetSample, nextNetState, livePublishPlan, liveSubscribePlan, rejoinDelay, shouldAutoRejoin, liveNetNotice, type LiveNetSample, type LiveNetState } from './live-network-rules';

const run = (start: LiveNetState, samples: LiveNetSample[]) => samples.reduce(nextNetState, start);
const ok: LiveNetSample = { quality: 'good', lossPct: 1, availableKbps: 1500, rttMs: 120 };
const weak: LiveNetSample = { quality: 'poor' };
const dead: LiveNetSample = { quality: 'lost' };

describe('adaptation du LIVE au réseau', () => {
  it('réduit l’image après deux mesures faibles, pas après une seule', () => {
    expect(run(LIVE_NET_START, [weak]).level).toBe('full');
    expect(run(LIVE_NET_START, [weak, weak]).level).toBe('reduced');
    expect(run(LIVE_NET_START, [weak, ok, weak]).level).toBe('full');
  });
  it('garde le son seul quand le réseau s’effondre', () => {
    expect(run(LIVE_NET_START, [dead, dead]).level).toBe('reduced');
    expect(run(LIVE_NET_START, [dead, dead, dead]).level).toBe('audio');
    expect(gradeNetSample({ quality: 'good', availableKbps: 60 }, 'full')).toBe('dead');
    expect(gradeNetSample({ quality: 'good', lossPct: 30 }, 'reduced')).toBe('dead');
  });
  it('ne coupe jamais le son et l’allège seulement', () => {
    for (const level of ['full', 'reduced', 'audio'] as const) expect(livePublishPlan('balanced', level).audioBitrate).toBeGreaterThan(0);
    expect(livePublishPlan('high', 'audio').video).toBe(false);
    expect(livePublishPlan('high', 'reduced')).toMatchObject({ video: true, layer: 'low' });
  });
  it('remonte lentement : dix secondes de bon réseau pour l’image complète, seize depuis le son seul', () => {
    const reduced: LiveNetState = { level: 'reduced', bad: 0, good: 0 };
    expect(run(reduced, [ok, ok, ok, ok]).level).toBe('reduced');
    expect(run(reduced, [ok, ok, ok, ok, ok]).level).toBe('full');
    const audio: LiveNetState = { level: 'audio', bad: 0, good: 0 };
    expect(run(audio, Array<LiveNetSample>(7).fill(ok)).level).toBe('audio');
    expect(run(audio, Array<LiveNetSample>(8).fill(ok)).level).toBe('reduced');
  });
  it('ignore le débit estimé en son seul, où plus rien ne le mesure', () => {
    expect(gradeNetSample({ quality: 'good', availableKbps: 40 }, 'audio')).toBe('ok');
  });
  it('respecte la qualité choisie par l’hôte quand le réseau est bon', () => {
    expect(livePublishPlan('high', 'full')).toMatchObject({ layer: 'high', fps: 30 });
    expect(livePublishPlan('balanced', 'full')).toMatchObject({ layer: 'medium', fps: 15 });
  });
  it('ne rallume pas l’image d’un spectateur en économie de données', () => {
    expect(liveSubscribePlan('max', 'full').video).toBe(false);
    expect(liveSubscribePlan('balanced', 'full')).toEqual({ video: true, layer: 'medium' });
    expect(liveSubscribePlan('high', 'reduced')).toEqual({ video: true, layer: 'low' });
    expect(liveSubscribePlan('high', 'audio').video).toBe(false);
  });
  it('reprend seul avec des attentes croissantes, puis s’arrête', () => {
    expect([0, 1, 2, 3, 4, 9].map(rejoinDelay)).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
    expect(rejoinDelay(14)).toBeNull();
  });
  it('ne revient jamais seul après une exclusion, un départ ou la fin du direct', () => {
    for (const reason of [1, 2, 4, 5, 10]) expect(shouldAutoRejoin(reason)).toBe(false);
    for (const reason of [0, 3, 9, 14, null, undefined]) expect(shouldAutoRejoin(reason)).toBe(true);
  });
  it('n’annonce rien quand la connexion est bonne', () => {
    expect(liveNetNotice('full')).toBe('');
    expect(liveNetNotice('audio')).toContain('son seul');
  });
});
