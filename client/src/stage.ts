import { scene } from '../art/scene.js';
import { compose } from '../art/art.js';
import { formOf } from '../../shared/rules';

export const SCENE = { w: 240, h: 150 } as const;
export const MOBILE_CROP = { x: 110, y: 28, w: 130, h: 84 } as const;
export type Layout = 'desktop' | 'mobile';

export function layoutFor(width: number): Layout {
  return width < 900 ? 'mobile' : 'desktop';
}

/** The largest integer scale at which the scene (or the mobile crop) fits the viewport. */
export function pixelScale(width: number, height: number): number {
  if (layoutFor(width) === 'mobile') return Math.max(1, Math.floor(width / MOBILE_CROP.w));
  return Math.max(1, Math.floor(Math.min(width / SCENE.w, height / SCENE.h)));
}


/** Idle cycle per form: [frame, share of the period] pairs, period in ms. Matches the mockup. */
const IDLE: Record<string, { ms: number; seq: [0 | 1, number][] }> = {
  kind: { ms: 1600, seq: [[0, 0.5], [1, 0.5]] },
  smug: { ms: 1200, seq: [[0, 0.5], [1, 0.5]] },
  angry: { ms: 160, seq: [[0, 0.5], [1, 0.5]] },
  scary: { ms: 2600, seq: [[0, 0.5], [1, 0.5]] },
  ascended: { ms: 1000, seq: [[0, 0.5], [1, 0.5]] },
  void: { ms: 1700, seq: [[0, 0.58], [1, 0.04], [0, 0.19], [1, 0.03], [0, 0.16]] },
};

function paintRects(ctx: CanvasRenderingContext2D, rects: { x: number; y: number; w: number; h: number; c: string }[]) {
  for (const r of rects) { ctx.fillStyle = r.c; ctx.fillRect(r.x, r.y, r.w, r.h); }
}

export function drawSensei(ctx: CanvasRenderingContext2D, step: number, frame: 0 | 1, x0 = 0, y0 = 0) {
  const { grid } = compose(step, frame);
  grid.forEach((row, y) => row.forEach((c, x) => { if (c) { ctx.fillStyle = c; ctx.fillRect(x0 + x, y0 + y, 1, 1); } }));
}

/** The whole classroom at 1 logical pixel per pixel, for one idle frame. */
function drawScene(ctx: CanvasRenderingContext2D, step: number, pct: number, frame: 0 | 1 = 0) {
  const s = scene(step, pct);
  paintRects(ctx, s.back);
  drawSensei(ctx, step, frame, s.sx, s.sy);
  paintRects(ctx, s.front);
}

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where two same-sized canvases differ, in their pixels (padded by one), or undefined when they are the same. */
function diffBox(a: HTMLCanvasElement, b: HTMLCanvasElement): { x: number; y: number; w: number; h: number } | undefined {
  const w = a.width, h = a.height;
  const pa = a.getContext('2d')!.getImageData(0, 0, w, h).data, pb = b.getContext('2d')!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (pa[i] === pb[i] && pa[i + 1] === pb[i + 1] && pa[i + 2] === pb[i + 2] && pa[i + 3] === pb[i + 3]) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return undefined;
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1);
  return { x: x0, y: y0, w: Math.min(w, x1 + 2) - x0, h: Math.min(h, y1 + 2) - y0 };
}

/**
 * Owns the scene canvas: keeps two pre-rendered idle frames and swaps them on the form's rhythm.
 * Only Sensei moves between the frames, so an idle swap repaints just the part of the canvas around her
 * (the angry form flips 12 times a second; repainting a whole 4K canvas for that is wasted work).
 */
export class Stage {
  private frames: HTMLCanvasElement[] = [];
  /** the part of the scene that differs between the two frames, in scene pixels */
  private moving?: { x: number; y: number; w: number; h: number };
  /** that part of each frame as painted on the canvas, in device pixels, and where it goes */
  private patches: HTMLCanvasElement[] = [];
  private patchAt = { x: 0, y: 0 };
  private timer = 0;
  step = 0;
  pct = 0;
  scale = 1;
  mode: Layout = 'desktop';

  constructor(private canvas: HTMLCanvasElement) {}

  resize(width: number, height: number) {
    this.mode = layoutFor(width);
    this.scale = pixelScale(width, height);
    const box = this.box();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = `${box.w * this.scale}px`;
    this.canvas.style.height = `${box.h * this.scale}px`;
    this.canvas.width = Math.round(box.w * this.scale * dpr);
    this.canvas.height = Math.round(box.h * this.scale * dpr);
    this.cutPatches();
    this.paint(0);
  }

  /** Shows Sensei at `step`, with `pct` raised hands. Nothing is redrawn when neither changed. */
  set(step: number, pct: number) {
    if (this.frames.length && step === this.step && pct === this.pct) return;
    this.step = step; this.pct = pct;
    this.frames = ([0, 1] as const).map((f) => {
      const c = document.createElement('canvas');
      c.width = SCENE.w; c.height = SCENE.h;
      drawScene(c.getContext('2d', { willReadFrequently: true })!, step, pct, f);
      return c;
    });
    this.moving = diffBox(this.frames[0], this.frames[1]);
    this.cutPatches();
    this.startIdle(step);
  }

  private box() { return this.mode === 'mobile' ? MOBILE_CROP : { x: 0, y: 0, ...SCENE }; }

  /**
   * Cuts the moving part out of each frame as a full paint would put it on the canvas, so an idle swap is an
   * exact pixel copy. (Clipping a scaled drawImage instead samples differently at fractional scales such as
   * a 125% display, and Sensei came out shifted.)
   */
  private cutPatches() {
    this.patches = [];
    const m = this.moving;
    if (!m || !this.frames.length || !this.canvas.width) return;
    const box = this.box(), k = this.canvas.width / box.w;
    const x = Math.max(0, Math.floor((m.x - box.x) * k)), y = Math.max(0, Math.floor((m.y - box.y) * k));
    const w = Math.min(this.canvas.width, Math.ceil((m.x + m.w - box.x) * k) + 1) - x;
    const h = Math.min(this.canvas.height, Math.ceil((m.y + m.h - box.y) * k) + 1) - y;
    if (w <= 0 || h <= 0) return; // she is outside the phone's crop
    const full = document.createElement('canvas');
    full.width = this.canvas.width; full.height = this.canvas.height;
    const fctx = full.getContext('2d')!;
    this.patches = this.frames.map((src) => {
      fctx.imageSmoothingEnabled = false;
      fctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, full.width, full.height);
      const p = document.createElement('canvas');
      p.width = w; p.height = h;
      p.getContext('2d')!.drawImage(full, x, y, w, h, 0, 0, w, h);
      return p;
    });
    this.patchAt = { x, y };
  }

  /** Paints frame `f`: the whole scene, or with `partial` only the part that moves. */
  private paint(f: 0 | 1, partial = false) {
    const ctx = this.canvas.getContext('2d')!;
    if (partial) {
      const p = this.patches[f];
      if (p) { ctx.clearRect(this.patchAt.x, this.patchAt.y, p.width, p.height); ctx.drawImage(p, this.patchAt.x, this.patchAt.y); }
      return;
    }
    const src = this.frames[f];
    if (!src) return;
    ctx.imageSmoothingEnabled = false;
    const box = this.box();
    ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, this.canvas.width, this.canvas.height);
  }

  startIdle(step: number) {
    clearTimeout(this.timer);
    this.paint(0);
    if (reducedMotion() || !this.patches.length) return;
    const { ms, seq } = IDLE[formOf(step)];
    let i = 0;
    const tick = () => {
      i = (i + 1) % seq.length;
      this.paint(seq[i][0], true);
      this.timer = window.setTimeout(tick, ms * seq[i][1]);
    };
    this.timer = window.setTimeout(tick, ms * seq[0][1]);
  }
}
