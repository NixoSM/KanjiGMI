import { scene } from '../art/scene.js';
import { compose } from '../art/art.js';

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

export function layout(): Layout {
  return layoutFor(window.innerWidth);
}

const formOf = (step: number) => (step < 4 ? 'kind' : step < 8 ? 'smug' : step < 12 ? 'angry' : step < 16 ? 'scary' : step < 19 ? 'ascended' : 'void');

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
export function drawScene(ctx: CanvasRenderingContext2D, step: number, pct: number, frame: 0 | 1 = 0) {
  const s = scene(step, pct);
  paintRects(ctx, s.back);
  drawSensei(ctx, step, frame, s.sx, s.sy);
  paintRects(ctx, s.front);
}

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Owns the scene canvas: keeps two pre-rendered idle frames and swaps them on the form's rhythm. */
export class Stage {
  private frames: HTMLCanvasElement[] = [];
  private timer = 0;
  step = 0;
  pct = 0;
  scale = 1;
  mode: Layout = 'desktop';

  constructor(private canvas: HTMLCanvasElement) {}

  resize(width: number, height: number) {
    this.mode = layoutFor(width);
    this.scale = pixelScale(width, height);
    const box = this.mode === 'mobile' ? MOBILE_CROP : { x: 0, y: 0, ...SCENE };
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = `${box.w * this.scale}px`;
    this.canvas.style.height = `${box.h * this.scale}px`;
    this.canvas.width = Math.round(box.w * this.scale * dpr);
    this.canvas.height = Math.round(box.h * this.scale * dpr);
    this.paint(0);
  }

  set(step: number, pct: number) {
    this.step = step; this.pct = pct;
    this.frames = ([0, 1] as const).map((f) => {
      const c = document.createElement('canvas');
      c.width = SCENE.w; c.height = SCENE.h;
      drawScene(c.getContext('2d')!, step, pct, f);
      return c;
    });
    this.startIdle(step);
  }

  private paint(f: 0 | 1) {
    const src = this.frames[f];
    if (!src) return;
    const ctx = this.canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const box = this.mode === 'mobile' ? MOBILE_CROP : { x: 0, y: 0, ...SCENE };
    ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, this.canvas.width, this.canvas.height);
  }

  startIdle(step: number) {
    clearTimeout(this.timer);
    this.paint(0);
    if (reducedMotion()) return;
    const { ms, seq } = IDLE[formOf(step)];
    let i = 0;
    const tick = () => {
      i = (i + 1) % seq.length;
      this.paint(seq[i][0]);
      this.timer = window.setTimeout(tick, ms * seq[i][1]);
    };
    this.timer = window.setTimeout(tick, ms * seq[0][1]);
  }
}
