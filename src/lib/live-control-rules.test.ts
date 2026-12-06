import { describe, expect, it } from 'vitest';
import { assertFutureLive, assertLiveModerator, liveDetailsSchema, liveDuration } from './live-control-rules';

describe('studio LIVE réel', () => {
  it('accepte un titre facultatif avec description et catégorie', () => {
    expect(liveDetailsSchema.parse({ title: '', description: 'Discussion PANU', category: 'discussion' })).toEqual({ title: '', description: 'Discussion PANU', category: 'discussion' });
  });
  it('refuse la modération à un spectateur non nommé', () => {
    expect(() => assertLiveModerator('spectateur', 'hôte', false)).toThrow();
  });
  it('autorise le modérateur nommé et l’hôte', () => {
    expect(() => assertLiveModerator('modérateur', 'hôte', true)).not.toThrow();
    expect(() => assertLiveModerator('hôte', 'hôte', false)).not.toThrow();
  });
  it('ne programme pas un direct dans le passé', () => {
    expect(() => assertFutureLive('2026-12-06T20:00:00Z', Date.parse('2026-12-06T20:23:00Z'))).toThrow();
    expect(() => assertFutureLive('2026-12-07T20:00:00Z', Date.parse('2026-12-06T20:23:00Z'))).not.toThrow();
  });
  it('calcule la durée depuis le démarrage enregistré', () => {
    expect(liveDuration('2026-12-06T20:23:00Z', Date.parse('2026-12-06T21:24:05Z'))).toBe('01:01:05');
    expect(liveDuration(null, Date.parse('2026-12-06T21:24:05Z'))).toBe('00:00:00');
  });
});