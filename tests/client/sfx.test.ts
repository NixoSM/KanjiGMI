// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { formCue, tickCue, Sfx, CUES, type Cue } from '../../client/src/sfx';

describe('formCue', () => {
  it('plays the new form when she rises into it', () => {
    expect(formCue(3, 4)).toBe('form-smug');
    expect(formCue(7, 8)).toBe('form-angry');
    expect(formCue(11, 12)).toBe('form-scary');
    expect(formCue(15, 16)).toBe('form-ascended');
    expect(formCue(18, 19)).toBe('form-void');
  });
  it('is silent within a form and on the way down', () => {
    expect(formCue(5, 6)).toBeUndefined();
    expect(formCue(4, 3)).toBeUndefined();
    expect(formCue(19, 18)).toBeUndefined();
  });
});

describe('tickCue', () => {
  it('plays each of the last five seconds once', () => {
    expect(tickCue(4900, 6)).toBe(5);
    expect(tickCue(4800, 5)).toBeUndefined();
    expect(tickCue(2100, 5)).toBe(3);
  });
  it('is silent above five seconds and at zero', () => {
    expect(tickCue(6000, 6)).toBeUndefined();
    expect(tickCue(5200, 6)).toBeUndefined();
    expect(tickCue(0, 1)).toBeUndefined();
  });
});

describe('Sfx', () => {
  const urls = Object.fromEntries(CUES.map((c) => [c, `/${c}.mp3`])) as Record<Cue, string>;
  beforeEach(() => localStorage.clear());
  it('runs silently where Web Audio is missing', () => {
    const s = new Sfx(urls, () => undefined);
    expect(() => { s.unlock(); s.play('right'); }).not.toThrow();
  });
  it('is on by default and remembers mute', () => {
    expect(new Sfx(urls, () => undefined).muted).toBe(false);
    new Sfx(urls, () => undefined).setMuted(true);
    expect(localStorage.getItem('kanji-sound')).toBe('0');
    expect(new Sfx(urls, () => undefined).muted).toBe(true);
  });
});
