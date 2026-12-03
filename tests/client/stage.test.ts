import { describe, it, expect } from 'vitest';
import { pixelScale, layoutFor, MOBILE_CROP } from '../../client/src/stage';

describe('stage', () => {
  it('picks the largest integer scale that fits the full scene on desktop', () => {
    expect(pixelScale(1440, 900)).toBe(6);
    expect(pixelScale(1280, 800)).toBe(5);
    expect(pixelScale(1920, 1080)).toBe(7);
    expect(pixelScale(1000, 640)).toBe(4);
  });
  it('fits the mobile crop to the phone width', () => {
    expect(pixelScale(390, 844)).toBe(3);
    expect(pixelScale(360, 780)).toBe(2);
    expect(pixelScale(430, 932)).toBe(3);
    expect(MOBILE_CROP).toEqual({ x: 110, y: 28, w: 130, h: 84 });
  });
  it('switches layout at 900 px wide', () => {
    expect(layoutFor(899)).toBe('mobile');
    expect(layoutFor(900)).toBe('desktop');
  });
});
