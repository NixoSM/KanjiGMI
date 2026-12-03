/**
 * The answer sheet for typed questions: a strip of exam paper with the kana written in pencil.
 * Drawn on a canvas (fillText), never as page text, like everything else the player answers into.
 */
export const PAPER = '#f2ead6', RULE = '#9fb7c9', MARGIN = '#d9827a', PENCIL = '#34313a', FAINT = '#9a948a';

export function sheetFont(px: number) { return `${px}px "DotGothic16", monospace`; }

export function paintSheet(cv: HTMLCanvasElement, kana: string, rest: string, caretOn: boolean): void {
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // a few grains of paper tooth, fixed so the sheet doesn't shimmer
  ctx.fillStyle = 'rgba(120,100,70,0.08)';
  for (let i = 0; i < 60; i++) ctx.fillRect((i * 97) % W, (i * 53) % H, 2, 2);
  const px = Math.max(1, Math.round(H / 60));
  ctx.fillStyle = RULE;
  ctx.fillRect(0, Math.round(H * 0.82), W, px);
  ctx.fillStyle = MARGIN;
  const mx = Math.round(Math.min(W * 0.08, H * 0.6));
  ctx.fillRect(mx, 0, px, H);

  // shrink the writing until it fits between the margin and the right edge
  let size = Math.round(H * 0.58);
  const room = W - mx - H * 0.5;
  ctx.font = sheetFont(size);
  const width = () => ctx.measureText(kana).width + ctx.measureText(rest).width * 0.8 + size * 0.6;
  while (size > 10 && width() > room) { size -= 1; ctx.font = sheetFont(size); }
  const base = Math.round(H * 0.76);
  let x = mx + Math.round(H * 0.25);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PENCIL;
  ctx.fillText(kana, x, base);
  x += ctx.measureText(kana).width;
  if (rest) {
    ctx.font = sheetFont(Math.round(size * 0.8));
    ctx.fillStyle = FAINT;
    ctx.fillText(rest, x + 2, base);
    x += ctx.measureText(rest).width + 2;
  }
  if (caretOn) {
    ctx.fillStyle = PENCIL;
    ctx.fillRect(Math.round(x + 3), base - size, Math.max(2, px * 2), Math.round(size * 1.05));
  }
}
