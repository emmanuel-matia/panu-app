import { describe, expect, it } from 'vitest';
import { isLiveReplay, LIVE_REPLAY_MAX_BYTES, replayFull, replayMaxMinutes, replayTitle } from './live-replay-rules';

describe('rediffusion LIVE', () => {
  it('reconnaît une rediffusion à sa catégorie', () => {
    expect(isLiveReplay('Replay LIVE')).toBe(true);
    expect(isLiveReplay('Sport')).toBe(false);
    expect(isLiveReplay(null)).toBe(false);
  });
  it('arrête l’enregistrement avant la limite de 200 Mo', () => {
    expect(LIVE_REPLAY_MAX_BYTES).toBe(200 * 1024 * 1024);
    expect(replayFull(197 * 1024 * 1024)).toBe(false);
    expect(replayFull(198 * 1024 * 1024)).toBe(true);
    expect(replayMaxMinutes()).toBe(28);
  });
  it('donne toujours un titre à la rediffusion', () => {
    expect(replayTitle('  Concert  ')).toBe('Concert');
    expect(replayTitle('   ')).toBe('Rediffusion du direct');
    expect(replayTitle('x'.repeat(150))).toHaveLength(100);
  });
});
