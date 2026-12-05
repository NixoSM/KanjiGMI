import type { QuestionView, RunState, AnswerResult, Glyph } from '../../shared/types';
import { formOf, stepsBefore, BANDS, dayKey, nextRollover } from '../../shared/rules';
import { Stage, layoutFor, pixelScale, reducedMotion } from './stage';
import { paintBoard, paintGlyph, CHALK, boxed, boxFrame, type BoardState } from './board';
import { boardScale, phoneBoard, fitGp } from './layouts';
import { NativeInput, type TypedState } from './typing';
import { paintSheet } from './sheet';
import { worthNow, countUp } from './worth';
import { MatchInput } from './match';
import { InputModel } from './input';
import { Countdown, clientRemaining } from './timer';
import { api, ApiError, type Stats, type Board } from './api';
import { line, miss, closing, daySeed, INTRO, type Line } from './lines';
import { ASK, FORM_COLOR, T, tr, getLang, setLang, untilLabel, qLabel, dateLabel, hintFor, placeLabel, senseiLabel, playersLabel, rankLabel, hardCountLabel, slipLabel, SEAL, type Lang } from './i18n';
import { shareText, renderCard } from './share';
import { Sfx, CUES, formCue, tickCue, type Cue } from './sfx';

const MAYU_HAPPY = new URL('../assets/mayu-happy.png', import.meta.url).href;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sfx = new Sfx(Object.fromEntries(CUES.map((c) => [c, new URL(`../assets/sfx/${c}.mp3`, import.meta.url).href])) as Record<Cue, string>);
/** the last of the final five seconds already beeped for this question */
let lastTick = 6;

const stage = new Stage($('#scene') as HTMLCanvasElement);
const boardcv = $('#boardcv') as HTMLCanvasElement;
const timer = new Countdown($('#timerplate .clock'), () => submit(true));
const mobileClock = $('#topbar .clock');

let run: RunState | undefined;
let q: QuestionView | undefined;
let model: InputModel | undefined;
let boardState: BoardState | undefined;
let busy = false;
let advance: (() => void) | undefined;
let blinkOn = true;
let typed: NativeInput | undefined;
let typedState: TypedState = { raw: '', kana: '', rest: '', bad: false };
const answerbox = $('#answerbox') as HTMLInputElement;
const sheetwrap = $('#sheetwrap');
let matcher: MatchInput | undefined;
const sheet = $('#sheet') as HTMLCanvasElement;
const coarse = () => matchMedia('(pointer: coarse)').matches;
/** the score as shown, which counts up after a correct answer */
let shownScore = 0;
/** when the current question arrived from the server, so its clock counts from then */
let receivedAt = 0;

/* ---------------- layout ---------------- */

function gpFor(): number {
  const dpr = window.devicePixelRatio || 1;
  const u = parseFloat(getComputedStyle($('#stage')).getPropertyValue('--u')) || 1;
  const mode = layoutFor(innerWidth);
  const s = boardScale(q?.layout ?? 'line', mode);
  // desktop: the exact scale, so the figure keeps its proportions to the board at any window size
  // (rounding 1.67 up to 2 is what pushed answer rows off the bottom); phones round, and their board grows to fit
  const gp = mode === 'desktop' ? s * u * dpr : Math.max(1, Math.round(s * dpr));
  return q ? fitGp(q, boardcv.width, boardcv.height, gp) : gp;
}

function sizeBoard() {
  const dpr = window.devicePixelRatio || 1;
  const desktop = layoutFor(innerWidth) === 'desktop';
  const u = parseFloat(getComputedStyle($('#stage')).getPropertyValue('--u')) || 1;
  const cssW = desktop ? 806 * u : Math.min(innerWidth - 36, 420);
  let cssH = desktop ? 272 * u : q?.layout === 'sentence' ? 160 : 140;
  if (!desktop && q && boxed(q)) {
    // phone boards grow to fit the figure, plus answer slots under a sliced word
    cssH = phoneBoard(q, cssW, dpr).cssH;
  }
  boardcv.style.width = `${cssW}px`; boardcv.style.height = `${cssH}px`;
  boardcv.width = Math.round(cssW * dpr); boardcv.height = Math.round(cssH * dpr);
}

function relayout() {
  const mode = layoutFor(innerWidth);
  // toggled, not assigned: the body also carries `hard` for a hard-mode run
  document.body.classList.toggle('desktop', mode === 'desktop');
  document.body.classList.toggle('mobile', mode === 'mobile');
  const s = pixelScale(innerWidth, innerHeight);
  const st = $('#stage');
  if (mode === 'desktop') {
    st.style.setProperty('--u', `${s / 6}px`);
    st.style.width = `${240 * s}px`; st.style.height = `${150 * s}px`;
  } else {
    st.style.removeProperty('--u'); st.style.width = ''; st.style.height = '';
  }
  stage.resize(innerWidth, innerHeight);
  sizeBoard();
  repaint();
}

function repaint() {
  if (boardState) paintBoard(boardcv, boardState, gpFor(), blinkOn);
}

/* ---------------- chrome ---------------- */

let lastLine: Line | undefined;
function say(l: Line) {
  lastLine = l;
  const ja = getLang() === 'ja';
  $('#bubble .ja').textContent = ja ? l.ja : '';
  $('#bubble .en').textContent = ja ? '' : l.en;
}

function setScore(n: number) { shownScore = n; $$('#scoreplate .score, #topbar .score').forEach((e) => (e.textContent = String(n).padStart(4, '0'))); }
function setCount(i: number) { $$('.count').forEach((e) => (e.textContent = `${Math.min(i + 1, 20)}/20`)); }

function setMagnets(history: (0 | 1)[], current: number) {
  const box = $('#magnets');
  const steps = stepsBefore(history);
  box.replaceChildren(...BANDS.map((_, i) => {
    const m = document.createElement('div');
    m.className = 'magnet';
    if (i < history.length) {
      m.classList.add(history[i] ? 'done' : 'miss');
      // a right answer's magnet takes the colour of the form she was in when you got it
      if (history[i]) m.style.background = FORM_COLOR[formOf(steps[i])];
    } else if (i === current) m.classList.add('now');
    return m;
  }));
}

/** 正 tally of correct answers, five strokes per character. */
function setTally(n: number) {
  const strokes = [[2, 2, 30, 4], [15, 2, 4, 32], [17, 16, 11, 4], [5, 16, 4, 18], [0, 32, 34, 4]];
  const out: HTMLElement[] = [];
  for (let g = 0; g * 5 < n && g < 3; g++) strokes.slice(0, Math.min(5, n - g * 5)).forEach(([x, y, w, h]) => {
    const i = document.createElement('i');
    i.style.cssText = `left:calc(${g * 42 + x} * var(--u));top:calc(${y} * var(--u));width:calc(${w} * var(--u));height:calc(${h} * var(--u))`;
    out.push(i);
  });
  $('#tally').replaceChildren(...out);
}

let lastSlip: [number, number | undefined] | undefined;
/** The slip always speaks about the question on the board: its rate so far, then the rate with your answer counted. */
function setSlip(index: number, pct?: number) {
  const s = $('#slip');
  s.hidden = false;
  lastSlip = [index, pct];
  const l = slipLabel(index, pct);
  s.querySelector('.what')!.textContent = l.what;
  s.querySelector('.pct')!.textContent = pct === undefined ? '—' : `${pct}%`;
  s.querySelector('.sub')!.textContent = l.sub;
}

/* ---------------- notebook ---------------- */

/**
 * Notebook glyphs: painted at two device px per bit and scaled down by CSS to fit their button,
 * so the browser smooths them instead of dropping strokes.
 */
function glyphCanvas(glyphs: Glyph[], color: string): HTMLCanvasElement {
  const gp = 4;
  const c = document.createElement('canvas');
  c.width = glyphs.length * 34 * gp - 2 * gp; c.height = 32 * gp;
  c.className = 'gl';
  const ctx = c.getContext('2d')!;
  glyphs.forEach((g, i) => paintGlyph(ctx, g, i * 34 * gp, 0, gp, color));
  return c;
}

/** The notebook's buttons for the current question, built once; `sync` updates them after each pick. */
let pickButtons: { id: string; b: HTMLButtonElement; g: Glyph[]; used?: boolean }[] = [];

function buildPicks() {
  const tiles = $('#tiles'), choices = $('#choices');
  pickButtons = [];
  if (!q) return;
  const list = q.choices ?? q.tiles?.map((t) => ({ id: t.id, g: [t.g] })) ?? [];
  const isChoice = !!q.choices;
  const buttons = list.map((c, k) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = isChoice ? 'choice' : 'tile';
    // number keys reach the first nine choices, or ten tiles (0 is the tenth)
    if (k < (isChoice ? 9 : 10)) { const key = document.createElement('span'); key.className = 'key'; key.textContent = String((k + 1) % 10); b.append(key); }
    b.append(glyphCanvas(c.g, INK));
    b.onclick = () => pick(c.id);
    pickButtons.push({ id: c.id, b, g: c.g });
    return b;
  });
  (isChoice ? choices : tiles).replaceChildren(...buttons);
  (isChoice ? tiles : choices).replaceChildren();
  syncPicks();
}

const INK = '#2e222f', USED_INK = '#9babb2';

function syncPicks() {
  if (!q || !model) return;
  const isChoice = !!q.choices;
  pickButtons.forEach(({ id, b, g, used: was }, k) => {
    const used = model!.used(id);
    if (isChoice) {
      b.classList.toggle('on', used);
      b.setAttribute('aria-pressed', String(used));
      b.setAttribute('aria-label', `${tr(T.choice)} ${k + 1}`);
      return;
    }
    b.classList.toggle('used', used);
    b.disabled = used || busy;
    b.setAttribute('aria-label', `${tr(T.tile)} ${k + 1}${used ? tr(T.used) : ''}`);
    // a used tile is greyed out in the notebook
    if (used !== !!was) b.querySelector('canvas')!.replaceWith(glyphCanvas(g, used ? USED_INK : INK));
    pickButtons[k].used = used;
  });
}

function canSubmit() {
  if (!model) return false;
  if (model.kind === 'typed') return !typedState.bad && (typedState.kana.length > 0 || typedState.rest.length > 0);
  if (model.kind === 'match') return !!matcher?.canSubmit();
  return model.canSubmit();
}

function syncInput() {
  if (!q || !model || !boardState) return;
  const byId = new Map((q.tiles ?? []).map((t) => [t.id, t.g]));
  boardState.filled = q.tiles ? model.value().map((id) => byId.get(id)!) : [];
  if (matcher && !boardState.reveal) { boardState.picks = matcher.pairs(); boardState.held = matcher.held(); }
  const empty = model.kind === 'typed' ? typedState.raw.length === 0 : model.kind === 'match' ? !matcher?.pairs().length && !matcher?.held() : model.value().length === 0;
  // during the reveal the go button is "next", and submit() owns it
  if (!boardState.reveal) ($('#go') as HTMLButtonElement).disabled = busy || !canSubmit();
  ($('#erase') as HTMLButtonElement).disabled = busy || empty;
  ($('#giveup') as HTMLButtonElement).disabled = busy;
  if (model.kind === 'typed') {
    paintTypedSheet();
    $('#imehint').hidden = !typedState.bad;
  }
  syncPicks();
  repaint();
}

function paintTypedSheet() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(sheet.clientWidth * dpr), h = Math.round(sheet.clientHeight * dpr);
  if (w && (sheet.width !== w || sheet.height !== h)) { sheet.width = w; sheet.height = h; }
  // kanji the keyboard committed are shown as written, so the player sees what to fix
  if (typedState.bad) paintSheet(sheet, '', typedState.raw, false);
  else paintSheet(sheet, typedState.kana, typedState.rest, !busy && blinkOn && document.activeElement === answerbox, q?.okuri?.g);
}

/** Matching on the board: a tap on a word, a reading or its dot picks it up or joins it. */
function boardTap(e: PointerEvent) {
  if (!q || q.input !== 'match' || !matcher || busy) return;
  const r = boardcv.getBoundingClientRect();
  const px = ((e.clientX - r.left) * boardcv.width) / r.width, py = ((e.clientY - r.top) * boardcv.height) / r.height;
  const gp = gpFor();
  const { boxes, ox, oy } = boxFrame(q, boardcv.width, boardcv.height, gp);
  const u = (px - ox) / gp, v = (py - oy) / gp;
  const rows = new Map<string, { x0: number; x1: number; y0: number; y1: number }>();
  for (const b of boxes) {
    const m = /^(?:dot\.(\w+)|pairs\.(left|right)\.(\d+)\.)/.exec(b.ref ?? '');
    if (!m) continue;
    const id = m[1] ?? q.pairs![m[2] as 'left' | 'right'][Number(m[3])].id;
    const a = rows.get(id) ?? { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    rows.set(id, { x0: Math.min(a.x0, b.x), x1: Math.max(a.x1, b.x + b.w), y0: Math.min(a.y0, b.y), y1: Math.max(a.y1, b.y + b.h) });
  }
  for (const [id, a] of rows) {
    if (u >= a.x0 - 6 && u <= a.x1 + 6 && v >= a.y0 - 6 && v <= a.y1 + 6) { matchPick(id); return; }
  }
}
boardcv.addEventListener('pointerdown', boardTap);

/** A matching pick: a bubble when it joins a line, a click when it only picks up the dot. */
function matchPick(id: string) {
  if (!matcher) return;
  const held = matcher.held();
  matcher.pick(id);
  sfx.play(held && !matcher.held() ? 'link' : 'pick');
  syncInput();
}

/** Local end-to-end tests only: where on screen a matching item's dot is. */
function matchPoint(id: string) {
  if (!q) return undefined;
  const { boxes, ox, oy } = boxFrame(q, boardcv.width, boardcv.height, gpFor());
  const b = boxes.find((x) => x.ref === `dot.${id}`);
  if (!b) return undefined;
  const r = boardcv.getBoundingClientRect(), gp = gpFor();
  return { x: r.left + ((ox + (b.x + b.w / 2) * gp) * r.width) / boardcv.width, y: r.top + ((oy + (b.y + b.h / 2) * gp) * r.height) / boardcv.height };
}

function pick(id: string) {
  if (busy || !model) return;
  const had = model.value().join();
  model.pick(id);
  if (model.value().join() !== had) sfx.play('pick');
  syncInput();
}

/* ---------------- the run ---------------- */

let goLabel: { ja: string; en: string } = T.answer;
function questionText() {
  if (!q) return;
  $('#qno').textContent = qLabel(q.index);
  $('#qask').textContent = tr(ASK[q.type]);
  $('#hint').textContent = hintFor(q.type, q.answerLen, q.input === 'typed');
}

function showQuestion(next: QuestionView) {
  q = next;
  busy = false;
  setSlip(next.index, next.pct);
  if (next._e2e) Object.assign(window, { __TEST_ANSWERS__: next._e2e, __matchPoint: matchPoint });
  typed?.detach(); typed = undefined; matcher = undefined;
  resetGiveUp();
  const kind = q.input;
  model = new InputModel(kind, (q.choices ?? q.tiles ?? []).map((t) => t.id), q.choices ? 1 : q.answerLen ?? 1);
  boardState = { q, filled: [] };
  buildPicks();
  $('#tiles').hidden = kind !== 'tiles';
  $('#choices').hidden = kind !== 'choices';
  const nChoices = q.choices?.length ?? 0;
  $('#choices').classList.toggle('many', nChoices > 4);
  // 9, 12 or 16 single kanji: a grid of two rows on a desk, four columns on a phone
  $('#choices').classList.toggle('grid', nChoices > 8);
  $('#choices').style.setProperty('--cols', String(Math.ceil(nChoices / 2)));
  // kanji tiles (build the word) sit in two rows like the choices; kana tiles keep one long row
  const kanjiTiles = (q.type === 'kaki' || q.type === 'yoji') && !!q.tiles;
  $('#tiles').classList.toggle('kanji', kanjiTiles);
  $('#tiles').classList.toggle('many', !kanjiTiles && (q.tiles?.length ?? 0) > 9);
  $('#tiles').style.setProperty('--cols', String(Math.ceil((q.tiles?.length ?? 0) / 2)));
  sheetwrap.hidden = kind !== 'typed';
  $('#imehint').hidden = true;
  $('#imehint').textContent = tr(T.kanaOnly);
  if (kind === 'typed') {
    typedState = { raw: '', kana: '', rest: '', bad: false };
    typed = new NativeInput(answerbox, (st) => { typedState = st; syncInput(); }, () => { if (canSubmit()) submit(false); });
    typed.attach();
    answerbox.disabled = false;
    // a phone opens its keyboard on a tap, not on its own; a desk can start typing at once
    if (!coarse()) typed.focus();
  }
  if (kind === 'match') matcher = new MatchInput(q.pairs!.left.map((l) => l.id), q.pairs!.right.map((r) => r.id));
  questionText();
  setCount(q.index);
  setMagnets(run!.history, q.index);
  const go = $('#go') as HTMLButtonElement;
  goLabel = T.answer;
  go.textContent = tr(goLabel);
  go.onclick = () => submit(false);
  $('#erase').hidden = kind === 'choices';
  sizeBoard();
  syncInput();
  lastTick = 6;
  sfx.play('chalk');
  timer.start(clientRemaining(q.remainingMs, receivedAt, performance.now()));
  syncClock();
}

function syncClock() {
  const src = $('#timerplate .clock');
  mobileClock.textContent = src.textContent;
  mobileClock.className = src.className;
  if (q && !busy) {
    const s = tickCue(timer.left(), lastTick);
    if (s !== undefined) { lastTick = s; sfx.play('tick'); }
  }
  syncWorth();
}

/** 配点: what a correct answer earns right now. Steady for 5 s, then it drops with the clock. */
function syncWorth() {
  const live = !!q && !busy && !!q.worth;
  $('#worthplate').hidden = !live;
  for (const el of $$('.worth')) {
    el.hidden = !live && el.closest('#topbar') !== null;
    if (!live || !q) continue;
    const left = timer.left();
    const n = worthNow(q.worth, q.limitSec, left);
    el.textContent = `+${n}`;
    el.classList.toggle('full', q.limitSec * 1000 - left < q.worth.flatMs);
  }
}

/* ---------------- giving up ---------------- */

let giveUpArmed = 0;
function resetGiveUp() {
  clearTimeout(giveUpArmed); giveUpArmed = 0;
  const b = $('#giveup');
  b.textContent = tr(T.giveUp);
  b.classList.remove('armed');
}
$('#giveup').onclick = () => {
  if (busy || !q) return;
  if (!giveUpArmed) {
    // the first tap only asks; the second, within 3 s, hands in a blank sheet
    const b = $('#giveup');
    b.textContent = tr(T.giveUpSure);
    b.classList.add('armed');
    giveUpArmed = window.setTimeout(resetGiveUp, 3000);
    return;
  }
  resetGiveUp();
  void submit(false, true);
};

/** The points a correct answer earned, rising from the notebook to the score, then the score counts up. */
function showGain(gained: number, from: number, to: number) {
  const desk = layoutFor(innerWidth) === 'desktop';
  const target = desk ? $('#scoreplate b') : $('#topbar .score');
  const plate = desk ? $('#scoreplate') : target.parentElement!;
  if (gained <= 0) { setScore(to); return; }
  const go = $('#go').getBoundingClientRect(), t = target.getBoundingClientRect();
  const g = document.createElement('div');
  g.className = 'gain';
  g.textContent = `+${gained}`;
  document.body.append(g);
  // the score lights up and counts, with its sound: the part that must happen with or without motion
  const land = () => {
    sfx.play('gain');
    target.classList.add('bump');
    plate.classList.remove('flash'); void plate.offsetWidth; plate.classList.add('flash');
    countUp(from, to, 600, setScore, () => target.classList.remove('bump'));
  };
  if (reducedMotion()) {
    // no travel: the points fade in beside the score and fade out
    g.classList.add('still');
    g.style.left = `${t.right + 12}px`; g.style.top = `${t.top + t.height / 2}px`;
    g.style.transform = 'translate(0, -50%)';
    const a = g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 1400 });
    a.onfinish = () => g.remove();
    land();
    return;
  }
  const x0 = go.left + go.width / 2, y0 = go.top, x1 = t.left + t.width / 2, y1 = t.top + t.height / 2;
  g.style.left = `${x0}px`; g.style.top = `${y0}px`;
  const anim = g.animate([
    { transform: 'translate(-50%, -50%) scale(.8)', opacity: 0 },
    { transform: 'translate(-50%, -170%) scale(1.25)', opacity: 1, offset: 0.25 },
    { transform: 'translate(-50%, -170%) scale(1.25)', opacity: 1, offset: 0.4 },
    { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0}px)) scale(.7)`, opacity: 0.9, offset: 0.9 },
    { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0}px)) scale(.6)`, opacity: 0 },
  ], { duration: 1200, easing: 'cubic-bezier(.3,.7,.3,1)' });
  anim.onfinish = () => { g.remove(); land(); };
}
setInterval(syncClock, 250);

async function submit(expired: boolean, giveUp = false) {
  if (busy || !q || !model || !run) return;
  busy = true;
  timer.stop();
  syncInput();
  syncWorth();
  // a timeout sends whatever is there
  const pickVal = model.kind === 'choices' ? { choice: model.value()[0] }
    : model.kind === 'typed' ? { typed: typed?.value() ?? '' }
    : model.kind === 'match' ? { pairs: matcher?.pairs() ?? [] }
    : { tiles: model.value() };
  let r: AnswerResult;
  try {
    // lazy: the next question comes from /api/run/next when the player moves on, and its clock starts then
    r = await api.answer(run.runId, q.index, { ...pickVal, ...(giveUp ? { giveUp: true } : {}), lazy: true });
  } catch (e) {
    busy = false;
    if (expired && !(e instanceof ApiError)) { setTimeout(() => submit(true), 1500); return; }
    say(T.lineDropped);
    syncInput();
    if (e instanceof ApiError && e.status === 409) return boot();
    return;
  }
  typed?.detach();
  answerbox.blur(); answerbox.disabled = true;
  $('#imehint').hidden = true;
  const before = run.step;
  run.history.push(r.correct ? 1 : 0);
  const scoreBefore = shownScore;
  run.score = r.score; run.index = q.index + 1;
  if (r.correct) showGain(r.gained, scoreBefore, r.score); else setScore(r.score);
  setSlip(q.index, r.pct);
  setTally(run.history.filter((h) => h).length);
  boardState = { q, filled: boardState?.filled ?? [], picks: boardState?.picks, reveal: { answer: r.answer, figure: r.figure, mark: r.correct ? 'right' : 'wrong' } };
  if (model.kind === 'typed') paintTypedSheet();
  repaint();
  setMagnets(run.history, -1);
  sfx.play(r.correct ? 'right' : r.gaveUp || expired || r.timeout ? 'timeup' : 'wrong');
  if (r.correct) {
    const rise = formCue(before, r.step);
    if (rise) setTimeout(() => sfx.play(rise), 450);
    say(line(r.step, true, daySeed(run.day)));
  } else {
    // a different gloat for each miss in a run, the same for everyone on the day; a miss never moves her back
    const gloat = miss(formOf(before), daySeed(run.day) + q.index);
    const lead = r.gaveUp ? T.gaveUp : expired || r.timeout ? T.timeUp : undefined;
    say(lead ? { ja: `${lead.ja}${gloat.ja}`, en: `${lead.en} ${gloat.en}` } : gloat);
  }
  run.step = r.step;
  stage.set(r.step, r.pct);
  const go = $('#go') as HTMLButtonElement;
  goLabel = r.done ? T.finish : T.next;
  go.textContent = tr(goLabel);
  go.disabled = true;
  await wait(900);
  go.disabled = false;
  await new Promise<void>((res) => {
    const t = setTimeout(res, 2600);
    advance = () => { clearTimeout(t); res(); };
    go.onclick = () => advance?.();
  });
  advance = undefined;
  if (r.done) { run.done = true; sfx.play('end'); return showResults(); }
  go.disabled = true;
  let next = r.next;
  for (let attempt = 0; !next && attempt < 3; attempt++) {
    try { next = await api.next(run.runId); } catch { await wait(1200); }
  }
  if (!next) { say(T.lineDropped); return boot(); }
  receivedAt = performance.now();
  showQuestion(next);
}

/* ---------------- intro & results ---------------- */

function boardMode(mode: 'question' | 'title') {
  const q = mode === 'question';
  boardcv.hidden = !q; $('#hint').hidden = !q; $('#qhead').hidden = !q; $('#tally').hidden = !q;
  $('#title').hidden = q; $('#results').hidden = q;
  $('#tiles').hidden = !q; $('#choices').hidden = true; $('#actions').hidden = !q;
  if (!q) { typed?.detach(); typed = undefined; sheetwrap.hidden = true; $('#imehint').hidden = true; $('#worthplate').hidden = true; for (const w of $$('#topbar .worth')) w.hidden = true; }
  $('#nbextra').hidden = q; $('#notebook').classList.toggle('extra', !q);
}

function showIntro() {
  boardMode('title');
  $('#title').textContent = tr(T.title);
  const r = $('#results');
  r.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'intro';
  const emote = document.createElement('img');
  emote.className = 'emote'; emote.src = MAYU_HAPPY; emote.alt = ':MayuHappy:'; emote.title = ':MayuHappy:'; emote.draggable = false;
  p.append(tr(T.intro), ' ', emote);
  r.append(p);
  say(INTRO);
  const nb = $('#nbextra');
  // two equal doors: the hard one is never hidden behind a toggle
  nb.innerHTML = `<div class="doors">
      <div class="door"><button type="button" class="pbtn plain" id="begin">${tr(T.start)}</button><div class="doorhelp" id="beginhelp">${tr(T.doorHelp)}</div></div>
      <div class="door hard"><button type="button" class="pbtn hardgo" id="beginhard" aria-describedby="hardhelp" aria-label="${tr(T.startHard).replace('{}', SEAL)}">${tr(T.startHard).split('{}').map((s) => s ? `<span>${s}</span>` : '').join(`<i class="seal" aria-hidden="true">${SEAL}</i>`)}</button><div class="doorhelp" id="hardhelp">${tr(T.hardDoorHelp)}</div></div>
    </div>
    <div class="note hardcount" id="hardcount" hidden></div>
    <div class="note">${tr(T.keysHelp)}. <a href="/about.html">${tr(T.about)}</a></div>`;
  ($('#begin') as HTMLButtonElement).setAttribute('aria-describedby', 'beginhelp');
  nb.append(countdownLine(), clubLine());
  $('#begin').onclick = () => begin(false);
  $('#beginhard').onclick = () => begin(true);
  ($('#begin') as HTMLButtonElement).focus({ preventScroll: true });
  const day = dayKey(Date.now());
  api.stats(day).then((s) => {
    const el = document.getElementById('hardcount');
    if (!el || typeof s.hard !== 'number') return;
    el.textContent = hardCountLabel(s.hard);
    el.hidden = false;
  }).catch(() => { /* the count is a nicety; the doors work without it */ });
}

/** One line inviting players to the visual-novel reading club on Discord. */
function clubLine(): HTMLElement {
  const p = document.createElement('div');
  p.className = 'note club';
  const a = document.createElement('a');
  a.href = 'https://discord.gg/vXNvyxU44k'; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.textContent = 'VN Club Resurrection';
  p.append(tr(T.clubPre), a, tr(T.clubPost));
  return p;
}

/** How long until tomorrow's questions, ticking; the page reloads once they are out. */
function countdownLine(): HTMLElement {
  const p = document.createElement('div');
  p.className = 'note countdown';
  const label = document.createElement('span'), time = document.createElement('b');
  time.style.fontWeight = 'normal';
  p.append(label, ' ', time);
  const due = nextRollover(Date.now());
  const paint = () => {
    const left = Math.max(0, due - Date.now());
    label.textContent = tr(T.nextIn);
    time.textContent = untilLabel(left);
    return left;
  };
  // stops once the line leaves the page; reloads when the new day is out
  const id = setInterval(() => {
    if (!p.isConnected) return clearInterval(id);
    if (paint() === 0) { clearInterval(id); setTimeout(() => location.reload(), 1500); }
  }, 1000);
  paint();
  return p;
}

function markHard(on: boolean) { document.body.classList.toggle('hard', on); }

async function begin(hard: boolean) {
  const doors = [$('#begin'), $('#beginhard')] as HTMLButtonElement[];
  for (const d of doors) d.disabled = true;
  sfx.unlock();
  sfx.play(hard ? 'hard' : 'start');
  try {
    run = await api.start(hard);
    receivedAt = performance.now();
  } catch (e) {
    say(e instanceof ApiError && e.status === 503
      ? T.noSet : T.lineDropped);
    for (const d of doors) d.disabled = false;
    return;
  }
  enter(run);
}

function enter(r: RunState) {
  markHard(r.hard);
  $('#date').textContent = dateLabel(r.day);
  setScore(r.score);
  setTally(r.history.filter((h) => h).length);
  stage.set(r.step, 0);
  if (r.done) return showResults();
  boardMode('question');
  say(r.index === 0 ? line(0, true, daySeed(r.day)) : T.resume);
  showQuestion(r.question!);
}

async function showResults() {
  if (!run) return;
  timer.stop();
  q = undefined; boardState = undefined;
  boardMode('title');
  setMagnets(run.history, -1);
  setCount(19);
  const form = formOf(run.step);
  stage.set(run.step, 0);
  say(closing(form, daySeed(run.day)));
  $('#title').textContent = tr(T.afterSchool);
  let stats: Stats | undefined, board: Board | undefined;
  try { [stats, board] = await Promise.all([api.stats(run.day), api.board(run.day)]); } catch { /* shown as empty */ }
  const place = stats?.mine;
  const res = $('#results');
  res.innerHTML = '';
  const left = document.createElement('div');
  left.innerHTML = `<div class="score">${run.score}<small style="font-size:.4em">${tr(T.pts)}</small>${run.hard ? `<i class="seal">${SEAL}</i>` : ''}</div>
    <p class="top">${place ? placeLabel(place) : tr(T.rankUnknown)}</p>
    <p>${senseiLabel(form)}</p>`;
  const hist = document.createElement('canvas');
  drawHistogram(hist, stats?.histogram ?? Array(30).fill(0), run.score);
  const n = document.createElement('p'); n.className = 'muted'; n.textContent = playersLabel(stats?.n ?? 0);
  left.append(n, hist);
  const right = document.createElement('div'); right.className = 'lb';
  right.innerHTML = `<p>${tr(T.todaysBoard)}</p>`;
  const ol = document.createElement('ol');
  for (const [rank, e] of (board?.top ?? []).slice(0, 10).entries()) {
    const li = document.createElement('li');
    const name = document.createElement('span'); name.textContent = e.nick;
    const sc = document.createElement('b'); sc.textContent = String(e.score); sc.style.fontWeight = 'normal';
    if (e.hard) { const seal = document.createElement('i'); seal.className = 'seal'; seal.textContent = SEAL; seal.title = tr(T.hardMark); name.append(' ', seal); }
    li.append(name, sc);
    if (board?.me && board.me.rank === rank + 1) li.className = 'me';
    ol.append(li);
  }
  if (!ol.children.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = tr(T.nobody); right.append(p); }
  right.append(ol);
  if (board?.me) { const p = document.createElement('p'); p.className = 'top'; p.textContent = rankLabel(board.me.rank); right.append(p); }
  else if (!place || place.counted) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = tr(T.signHint); right.append(p); }
  res.append(left, right);

  const nb = $('#nbextra');
  // signing is the one thing to do here, so it comes first and is the red button; sharing is secondary
  nb.innerHTML = `<form class="row" id="signform"><input id="nick" maxlength="12" autocomplete="nickname" placeholder="${tr(T.nick)}" aria-label="${tr(T.nick)}"><button type="submit" class="pbtn go" id="sign">${tr(T.sign)}</button></form>
    <div class="row"><button type="button" class="pbtn plain" id="copy">${tr(T.copy)}</button><button type="button" class="pbtn plain" id="saveimg">${tr(T.image)}</button></div>
    <div class="note" id="note" role="status"></div>`;
  nb.append(countdownLine(), clubLine());
  const note = $('#note');
  $('#copy').onclick = async () => {
    const text = shareText(run!.day, run!.history, run!.step, run!.score, place, getLang(), run!.hard) + `\n${location.origin}`;
    try { await navigator.clipboard.writeText(text); note.textContent = tr(T.copied); } catch { note.textContent = text; }
  };
  $('#saveimg').onclick = () => {
    const cv = renderCard(document.createElement('canvas'), { day: run!.day, history: run!.history, step: run!.step, score: run!.score, place, histogram: stats?.histogram ?? [], mine: run!.score, hard: run!.hard }, getLang());
    const a = document.createElement('a'); a.download = `kanji-${run!.day}.png`; a.href = cv.toDataURL('image/png'); a.click();
  };
  if (board?.me) { ($('#nick') as HTMLInputElement).disabled = true; ($('#sign') as HTMLButtonElement).disabled = true; note.textContent = tr(T.alreadyOn); }
  else if (place && !place.counted) { $('#signform').hidden = true; note.textContent = tr(T.alreadyToday); }
  ($('#signform') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    const nick = ($('#nick') as HTMLInputElement).value.trim();
    if (!nick || ($('#sign') as HTMLButtonElement).disabled) { ($('#nick') as HTMLInputElement).focus(); note.textContent = tr(T.nickFirst); return; }
    try { await api.sign(run!.runId, nick); note.textContent = tr(T.signed); showResults(); }
    catch (e) { note.textContent = tr(e instanceof ApiError && e.status === 409 ? T.alreadyToday : T.badNick); }
  };
}

function drawHistogram(cv: HTMLCanvasElement, bins: number[], mine: number) {
  const dpr = window.devicePixelRatio || 1;
  const desktop = layoutFor(innerWidth) === 'desktop';
  const u = desktop ? parseFloat(getComputedStyle($('#stage')).getPropertyValue('--u')) || 1 : 1;
  const w = Math.round((desktop ? 360 * u : Math.min(innerWidth - 40, 360)) * dpr), h = Math.round((desktop ? 70 * u : 64) * dpr);
  cv.width = w; cv.height = h; cv.style.width = `${w / dpr}px`; cv.style.height = `${h / dpr}px`;
  const ctx = cv.getContext('2d')!;
  const max = Math.max(1, ...bins), bw = Math.floor(w / bins.length), me = Math.min(bins.length - 1, Math.floor(mine / 50));
  bins.forEach((n, i) => {
    const bh = Math.max(i === me ? 4 * dpr : n ? 2 * dpr : 0, Math.round((n / max) * (h - 4 * dpr)));
    ctx.fillStyle = i === me ? '#fbff86' : '#547e64';
    ctx.fillRect(i * bw, h - 2 * dpr - bh, bw - Math.max(1, Math.round(dpr * 2)), bh);
  });
  ctx.fillStyle = CHALK; ctx.fillRect(0, h - 2 * dpr, bins.length * bw, 2 * dpr);
}

/* ---------------- input wiring ---------------- */

$('#erase').onclick = () => {
  if (busy || !model) return;
  if (model.kind === 'typed') { typed?.erase(); if (!coarse()) typed?.focus(); }
  else if (model.kind === 'match') { if (matcher?.pairs().length || matcher?.held()) sfx.play('unpick'); matcher?.undo(); syncInput(); }
  else { if (model.value().length) sfx.play('unpick'); model.erase(); syncInput(); }
};
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
  if (advance && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); advance(); return; }
  if (!model || busy) return;
  if (model.kind === 'typed') return; // TypedInput reads the keys
  if (e.key === 'Backspace') { e.preventDefault(); $('#erase').click(); return; }
  if (e.key === 'Enter') { if (canSubmit() && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); submit(false); } return; }
  if (model.kind === 'match') {
    // 1–3 pick a word, 4–6 a reading
    const n = Number(e.key);
    if (matcher && n >= 1 && n <= 6) { e.preventDefault(); matchPick(n <= 3 ? matcher.left[n - 1] : matcher.right[n - 4]); }
    return;
  }
  const n = model.ids.length;
  const id = model.kind === 'choices' ? (/^[1-9]$/.test(e.key) && Number(e.key) <= n ? model.ids[Number(e.key) - 1] : undefined) : model.keyToId(e.key);
  if (id) { e.preventDefault(); pick(id); }
});
for (const el of [boardcv, $('#tiles'), $('#choices'), $('#scene'), sheet]) {
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('dragstart', (e) => e.preventDefault());
}
setInterval(() => {
  if (boardState && !boardState.reveal && !reducedMotion()) { blinkOn = !blinkOn; repaint(); if (model?.kind === 'typed' && !busy) paintTypedSheet(); }
}, 500);
// a window drag fires resize many times a frame: lay out once per frame
let relayoutQueued = 0;
addEventListener('resize', () => { if (!relayoutQueued) relayoutQueued = requestAnimationFrame(() => { relayoutQueued = 0; relayout(); }); });

/* ---------------- boot ---------------- */

/* ---------------- language ---------------- */

/** static chrome carries data-t="key" (text) or data-t-aria="key" (aria-label) */
function staticText() {
  for (const el of $$('[data-t]')) el.textContent = tr(T[el.dataset.t as keyof typeof T]);
  for (const el of $$('[data-t-aria]')) el.setAttribute('aria-label', tr(T[el.dataset.tAria as keyof typeof T]));
  for (const btn of $$('.langbtn')) {
    btn.textContent = tr(T.langSwitch);
    btn.setAttribute('aria-label', tr(T.langSwitchLabel));
  }
  document.title = tr(T.title);
  paintSound();
}

function switchLang(l: Lang) {
  setLang(l);
  staticText();
  const keep = lastLine;
  if (lastSlip && !$('#slip').hidden) setSlip(...lastSlip);
  $('#date').textContent = dateLabel(run?.day ?? dayKey(Date.now()));
  if (q) {
    questionText();
    $('#go').textContent = tr(goLabel);
    syncInput();
  } else if (run?.done) {
    void showResults().then(() => { if (keep) say(keep); });
  } else if (!run) {
    showIntro();
  }
  if (keep) say(keep);
}
for (const btn of $$('.langbtn')) btn.onclick = () => switchLang(getLang() === 'ja' ? 'en' : 'ja');

/* ---------------- sound ---------------- */

function paintSound() {
  for (const b of $$('.soundbtn')) {
    b.classList.toggle('off', sfx.muted);
    b.setAttribute('aria-pressed', String(!sfx.muted));
    b.setAttribute('aria-label', tr(sfx.muted ? T.soundOff : T.soundOn));
    b.title = tr(sfx.muted ? T.soundOff : T.soundOn);
  }
}
for (const b of $$('.soundbtn')) b.onclick = () => { sfx.setMuted(!sfx.muted); sfx.unlock(); paintSound(); };
// browsers keep audio asleep until the first gesture
for (const ev of ['pointerdown', 'keydown'] as const) addEventListener(ev, () => sfx.unlock(), { capture: true });

async function boot() {
  // back to the title (also after a lost connection): nothing of an earlier question stays live under it
  timer.stop();
  run = undefined; q = undefined; model = undefined; boardState = undefined; matcher = undefined;
  typed?.detach(); typed = undefined;
  setLang(getLang());
  staticText();
  $('#date').textContent = dateLabel(dayKey(Date.now()));
  relayout();
  stage.set(0, 0);
  setMagnets([], -1);
  setScore(0);
  showIntro();
}
// canvases that write in DotGothic16 (the answer sheet) repaint once it arrives
document.fonts?.addEventListener?.('loadingdone', () => relayout());
document.fonts?.ready.then(() => relayout());
boot();
