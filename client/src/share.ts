import type { Form } from '../../shared/types';
import { formOf, stepsBefore } from '../../shared/rules';
import { FORM_NAME, FORM_COLOR, placeLabel, type Lang, type Place } from './i18n';
import { drawSensei } from './stage';
import { scene } from '../art/scene.js';

/** The Wordle-style share text. It contains no question content. `place` is left out when the ranking could not be read. */
export function shareText(day: string, history: (0 | 1)[], step: number, score: number, place: Place | undefined, lang: Lang, hard = false): string {
  const md = `${day.slice(5, 7)}/${day.slice(8, 10)}`;
  const squares = Array.from({ length: 4 }, (_, i) => history.slice(i * 5, i * 5 + 5).map((h) => (h ? '🟩' : '🟥')).join('')).join(' ');
  const f = FORM_NAME[formOf(step)];
  const ja = lang === 'ja';
  const stats = [ja ? `先生：${f.ja}` : `Sensei: ${f.en}`, ja ? `${score}点` : `${score} pts`, ...(place ? [placeLabel(place, lang)] : [])].join(ja ? ' ｜ ' : ' | ');
  return `${ja ? '放課後の漢字テスト' : 'After-school Kanji Test'} ${md}${hard ? (ja ? ' 【難】' : ' [HARD]') : ''}\n${squares}\n${stats}`;
}

export interface CardData { day: string; history: (0 | 1)[]; step: number; score: number; place?: Place; histogram: number[]; mine: number; hard?: boolean }

/** A 1200×630 share image in the game's pixel style. Returns the canvas it drew on. */
export function renderCard(cv: HTMLCanvasElement, d: CardData, lang: Lang = 'ja'): HTMLCanvasElement {
  cv.width = 1200; cv.height = 630;
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const form: Form = formOf(d.step);
  // her mood sky: crop the classroom window from the scene at her final step
  const s = scene(d.step, 0);
  const sky = document.createElement('canvas'); sky.width = 240; sky.height = 150;
  const sc = sky.getContext('2d')!;
  for (const r of s.back) { sc.fillStyle = r.c; sc.fillRect(r.x, r.y, r.w, r.h); }
  ctx.fillStyle = '#165a4c'; ctx.fillRect(0, 0, 1200, 630);
  ctx.drawImage(sky, 172, 14, 66, 100, 820, 0, 380, 576);
  // Sensei at 8×
  const sp = document.createElement('canvas'); sp.width = 40; sp.height = 64;
  drawSensei(sp.getContext('2d')!, d.step, 0);
  ctx.drawImage(sp, 0, 0, 40, 64, 850, 64, 320, 512);
  // frame
  ctx.fillStyle = '#9e4539'; ctx.fillRect(0, 576, 1200, 54); ctx.fillRect(0, 0, 18, 630); ctx.fillRect(0, 0, 1200, 18); ctx.fillRect(1182, 0, 18, 630);
  ctx.fillStyle = '#6e2727'; ctx.fillRect(18, 18, 6, 558); ctx.fillRect(18, 570, 802, 6);
  // magnets, coloured like the board's: the form she was in when you got each one right
  const steps = stepsBefore(d.history);
  d.history.forEach((h, i) => {
    ctx.fillStyle = h ? FORM_COLOR[formOf(steps[i])] : '#2b6b5c';
    ctx.fillRect(60 + i * 36, 60, 24, 24);
    ctx.fillStyle = h ? 'rgba(255,255,255,0.5)' : 'rgba(9,6,10,0.3)'; ctx.fillRect(60 + i * 36, 60, 24, 4);
  });
  // text
  ctx.fillStyle = '#f3f1e7';
  ctx.font = '40px "DotGothic16", monospace';
  ctx.fillText(`${lang === 'ja' ? '放課後の漢字テスト' : 'After-school Kanji Test'}  ${d.day.slice(5, 7)}/${d.day.slice(8, 10)}`, 60, 150);
  ctx.font = '120px "DotGothic16", monospace';
  ctx.fillStyle = '#fbb954'; ctx.fillText(String(d.score), 60, 290);
  if (d.hard) {
    // a red hanko after the score
    const x = 60 + ctx.measureText(String(d.score)).width + 28;
    ctx.fillStyle = '#e83b3b'; ctx.fillRect(x, 200, 84, 84);
    ctx.fillStyle = '#165a4c'; ctx.fillRect(x + 6, 206, 72, 72);
    ctx.fillStyle = '#e83b3b'; ctx.font = '60px "DotGothic16", monospace';
    ctx.textAlign = 'center'; ctx.fillText('難', x + 42, 264); ctx.textAlign = 'left';
  }
  ctx.font = '36px "DotGothic16", monospace';
  if (d.place) { ctx.fillStyle = '#f3f1e7'; ctx.fillText(placeLabel(d.place, lang), 60, 345); }
  ctx.fillStyle = '#fbff86'; ctx.fillText(lang === 'ja' ? `先生：${FORM_NAME[form].ja}` : `Sensei: ${FORM_NAME[form].en}`, 60, 395);
  // distribution
  const max = Math.max(1, ...d.histogram), bw = 24, x0 = 60, base = 540;
  const bin = Math.min(d.histogram.length - 1, Math.floor(d.mine / 50));
  d.histogram.forEach((n, i) => {
    const h = Math.round((n / max) * 110);
    ctx.fillStyle = i === bin ? '#fbff86' : '#547e64';
    ctx.fillRect(x0 + i * bw, base - Math.max(h, i === bin ? 6 : 2), bw - 4, Math.max(h, i === bin ? 6 : 2));
  });
  ctx.fillStyle = '#f3f1e7'; ctx.fillRect(x0, base, 30 * bw - 4, 3);
  return cv;
}
