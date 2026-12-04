import { describe, it, expect } from 'vitest';
import { liveGrid, liveNetwork, acceptedHeartEvent } from './live-experience-rules';
describe('LIVE presentation and real reactions', () => {
  it('fits host plus one to ten guests without empty spectator tiles', () => {
    for (let guests = 0; guests <= 10; guests++) {
      const n = guests + 1; const grid = liveGrid(n, 'grid');
      expect(grid.rows * grid.columns).toBeGreaterThanOrEqual(n);
      expect(grid.columns).toBeLessThanOrEqual(3);
    }
  });
  it('focuses a speaker without changing grid mode', () => { expect(liveGrid(11, 'focus').focus).toBe(true); expect(liveGrid(11, 'grid').focus).toBe(false); });
  it('applies three real bandwidth levels including audio-only', () => { expect(liveNetwork('max').video).toBe(false); expect(liveNetwork('balanced').bitrate).toBe(450000); expect(liveNetwork('high').bitrate).toBe(2000000); });
  it('rejects participant-forged heart totals', () => { const m = { t: 'hearts', total: 12, quantity: 3 }; expect(acceptedHeartEvent(m, undefined)).toBe(true); expect(acceptedHeartEvent(m, 'viewer')).toBe(false); expect(acceptedHeartEvent({ ...m, quantity: 51 }, undefined)).toBe(false); });
});