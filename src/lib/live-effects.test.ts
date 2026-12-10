import { describe, it, expect } from 'vitest';
import { canvasFilter, clampForce, coverCrop, DEFAULT_LOOK, needsFace, needsSegmentation } from './live-effects';
describe('live effects', () => {
  it('no effect means no filter', () => expect(canvasFilter(DEFAULT_LOOK)).toBe('none'));
  it('black & white filter applies grayscale', () => expect(canvasFilter({ ...DEFAULT_LOOK, filtre: 'nb' })).toContain('grayscale(1)'));
  it('landscape camera is cropped to fill a 9:16 frame', () => { const c = coverCrop(1280, 720, 720, 1280); expect(c.h).toBe(1280); expect(c.w).toBeGreaterThan(720); });
  it('virtual backgrounds need segmentation, overlays do not', () => { expect(needsSegmentation({ ...DEFAULT_LOOK, fond: 'photo' })).toBe(true); expect(needsSegmentation({ ...DEFAULT_LOOK, fond: 'vignette' })).toBe(false); });
  it('the intensity slider doses a filter live', () => { expect(canvasFilter({ ...DEFAULT_LOOK, filtre: 'nb', force: { ...DEFAULT_LOOK.force, filtre: 50 } })).toBe('grayscale(0.5)'); expect(canvasFilter({ ...DEFAULT_LOOK, filtre: 'nb', force: { ...DEFAULT_LOOK.force, filtre: 0 } })).toBe('none'); });
  it('Optimiser only changes the image once switched on', () => { expect(canvasFilter({ ...DEFAULT_LOOK, optimiser: true })).toContain('brightness('); expect(canvasFilter({ ...DEFAULT_LOOK, optimiser: true, force: { ...DEFAULT_LOOK.force, optimiser: 0 } })).toBe('none'); });
  it('smoothing grows with the beauty intensity', () => { expect(canvasFilter({ ...DEFAULT_LOOK, beaute: 'doux', force: { ...DEFAULT_LOOK.force, beaute: 100 } })).toContain('blur(1.4px)'); expect(canvasFilter({ ...DEFAULT_LOOK, beaute: 'doux', force: { ...DEFAULT_LOOK.force, beaute: 50 } })).toContain('blur(0.7px)'); });
  it('makeup needs face tracking only when chosen and visible', () => { expect(needsFace(DEFAULT_LOOK)).toBe(false); expect(needsFace({ ...DEFAULT_LOOK, maquillage: 'rouge' })).toBe(true); expect(needsFace({ ...DEFAULT_LOOK, maquillage: 'rouge', force: { ...DEFAULT_LOOK.force, maquillage: 0 } })).toBe(false); });
  it('intensity stays between 0 and 100', () => { expect(clampForce(140)).toBe(100); expect(clampForce(-3)).toBe(0); expect(clampForce(Number.NaN)).toBe(0); });
});
