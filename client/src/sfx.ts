import { formOf } from '../../shared/rules';

/** Every sound the game plays. Picked by Nicola on the audition page, 2026-12-04. */
export const CUES = ['start', 'chalk', 'pick', 'unpick', 'link', 'right', 'wrong', 'timeup', 'tick', 'gain',
  'form-smug', 'form-angry', 'form-scary', 'form-ascended', 'form-void', 'end', 'hard'] as const;
export type Cue = (typeof CUES)[number];

const FORM_CUE: Record<string, Cue | undefined> = {
  smug: 'form-smug', angry: 'form-angry', scary: 'form-scary', ascended: 'form-ascended', void: 'form-void',
};
const ORDER = ['kind', 'smug', 'angry', 'scary', 'ascended', 'void'];

/** The sound for Sensei's change of form, only when she rises into a new one. */
export function formCue(before: number, after: number): Cue | undefined {
  const a = formOf(before), b = formOf(after);
  return ORDER.indexOf(b) > ORDER.indexOf(a) ? FORM_CUE[b] : undefined;
}

/** Which of the last five seconds to beep now, if the clock just entered one we have not beeped yet. */
export function tickCue(leftMs: number, lastSec: number): number | undefined {
  const sec = Math.ceil(leftMs / 1000);
  return sec >= 1 && sec <= 5 && sec < lastSec ? sec : undefined;
}

const KEY = 'kanji-sound';
const VOLUME = 0.3;

type Ctx = AudioContext;
const defaultCtx = (): Ctx | undefined => {
  const C = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  try { return C ? new C() : undefined; } catch { return undefined; }
};

/** Plays the cues through one gain node. Fails silent: no Web Audio, a blocked context or a bad file just means no sound. */
export class Sfx {
  muted: boolean;
  private ctx?: Ctx;
  private gain?: GainNode;
  private buffers = new Map<Cue, AudioBuffer>();

  constructor(private urls: Record<Cue, string>, makeCtx: () => Ctx | undefined = defaultCtx) {
    let stored: string | null = null;
    try { stored = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    this.muted = stored === '0';
    this.ctx = makeCtx();
    if (!this.ctx) return;
    try {
      this.gain = this.ctx.createGain();
      this.gain.gain.value = this.muted ? 0 : VOLUME;
      this.gain.connect(this.ctx.destination);
    } catch { this.ctx = undefined; return; }
    for (const c of CUES) void this.load(c);
  }

  private async load(c: Cue) {
    try {
      const data = await (await fetch(this.urls[c])).arrayBuffer();
      this.buffers.set(c, await this.ctx!.decodeAudioData(data));
    } catch { /* that one stays silent */ }
  }

  /** Call from a user gesture: browsers keep audio suspended until then. */
  unlock() {
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {});
  }

  play(c: Cue) {
    if (this.muted || !this.ctx || !this.gain) return;
    const buf = this.buffers.get(c);
    if (!buf) return;
    try {
      this.unlock();
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.gain);
      src.start();
    } catch { /* ignore */ }
  }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem(KEY, m ? '0' : '1'); } catch { /* storage blocked */ }
    if (this.gain && this.ctx) this.gain.gain.setValueAtTime(m ? 0 : VOLUME, this.ctx.currentTime);
  }
}
