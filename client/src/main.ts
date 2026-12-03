import type { QuestionView, RunState, AnswerResult, Glyph } from '../../shared/types';
import { formOf, BANDS, dayKey } from '../../shared/rules';
import { Stage, layoutFor, pixelScale, reducedMotion } from './stage';
import { paintBoard, paintGlyph, CHALK, type BoardState } from './board';
import { InputModel } from './input';
import { Countdown, clientRemaining } from './timer';
import { api, ApiError, type Stats, type Board } from './api';
import { line, MISS, INTRO, CLOSING, type Line } from './lines';
import { ASK, FORM_COLOR, T, tr, getLang, setLang, qLabel, dateLabel, hintFor, placeLabel, senseiLabel, playersLabel, rankLabel, slipLabel, type Lang } from './i18n';
import { shareText, renderCard } from './share';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
/** when the current question arrived from the server, so its clock counts from then */
let receivedAt = 0;

/* ---------------- layout ---------------- */

function gpFor(): number {
  const dpr = window.devicePixelRatio || 1;
  const u = parseFloat(getComputedStyle($('#stage')).getPropertyValue('--u')) || 1;
  if (layoutFor(innerWidth) === 'desktop') return Math.max(1, Math.round(2 * u * dpr));
  return Math.max(1, Math.round((q?.type === 'bunyomi' ? 1 : q?.type === 'hub' ? 1.25 : 1.5) * dpr));
}

function sizeBoard() {
  const dpr = window.devicePixelRatio || 1;
  const desktop = layoutFor(innerWidth) === 'desktop';
  const u = parseFloat(getComputedStyle($('#stage')).getPropertyValue('--u')) || 1;
  const cssW = desktop ? 806 * u : Math.min(innerWidth - 36, 420);
  const cssH = desktop ? 272 * u : q?.type === 'hub' ? 180 : q?.type === 'bunyomi' ? 160 : 140;
  boardcv.style.width = `${cssW}px`; boardcv.style.height = `${cssH}px`;
  boardcv.width = Math.round(cssW * dpr); boardcv.height = Math.round(cssH * dpr);
}

function relayout() {
  const mode = layoutFor(innerWidth);
  document.body.className = mode;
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
  renderTiles();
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

function setScore(n: number) { $$('.score').forEach((e) => (e.textContent = String(n).padStart(4, '0'))); }
function setCount(i: number) { $$('.count').forEach((e) => (e.textContent = `${Math.min(i + 1, 20)}/20`)); }

function setMagnets(history: (0 | 1)[], current: number) {
  const box = $('#magnets');
  box.replaceChildren(...BANDS.map((_, i) => {
    const m = document.createElement('div');
    m.className = 'magnet';
    if (i < history.length) {
      m.classList.add(history[i] ? 'done' : 'miss');
      if (history[i]) m.style.background = FORM_COLOR[formOf(stepAfter(history, i))];
    } else if (i === current) m.classList.add('now');
    return m;
  }));
}
/** Sensei's step right after answer i, replayed from the history. */
function stepAfter(h: (0 | 1)[], i: number) {
  let s = 0;
  for (let k = 0; k <= i; k++) s = h[k] ? Math.min(19, s + 1) : Math.max(0, s - 1);
  return Math.max(0, s - 1);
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

let lastSlip: [number, number] | undefined;
function setSlip(index: number, pct: number) {
  const s = $('#slip');
  s.hidden = false;
  lastSlip = [index, pct];
  const l = slipLabel(index, pct);
  s.querySelector('.what')!.textContent = l.what;
  s.querySelector('.pct')!.textContent = `${pct}%`;
  s.querySelector('.sub')!.textContent = l.sub;
}

/* ---------------- notebook ---------------- */

function glyphCanvas(glyphs: Glyph[], color: string): HTMLCanvasElement {
  const dpr = window.devicePixelRatio || 1, gp = Math.max(1, Math.round(dpr));
  const c = document.createElement('canvas');
  c.width = glyphs.length * 34 * gp - 2 * gp; c.height = 32 * gp;
  c.style.width = `${c.width / dpr}px`; c.style.height = `${c.height / dpr}px`;
  const ctx = c.getContext('2d')!;
  glyphs.forEach((g, i) => paintGlyph(ctx, g, i * 34 * gp, 0, gp, color));
  return c;
}

function renderTiles() {
  const tiles = $('#tiles'), choices = $('#choices');
  if (!q || !model) return;
  if (q.choices) {
    tiles.hidden = true; choices.hidden = false;
    choices.replaceChildren(...q.choices.map((c, k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'choice' + (model!.used(c.id) ? ' on' : '');
      b.setAttribute('aria-label', `${tr(T.choice)} ${k + 1}`);
      b.setAttribute('aria-pressed', String(model!.used(c.id)));
      const key = document.createElement('span'); key.className = 'key'; key.textContent = String(k + 1);
      b.append(key, glyphCanvas(c.g, '#2e222f'));
      b.onclick = () => pick(c.id);
      return b;
    }));
  } else if (q.tiles) {
    choices.hidden = true; tiles.hidden = false;
    tiles.replaceChildren(...q.tiles.map((t, k) => {
      const used = model!.used(t.id);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tile' + (used ? ' used' : '');
      b.disabled = used || busy;
      b.setAttribute('aria-label', `${tr(T.tile)} ${k + 1}${used ? tr(T.used) : ''}`);
      if (k < 10) { const key = document.createElement('span'); key.className = 'key'; key.textContent = String((k + 1) % 10); b.append(key); }
      b.append(glyphCanvas([t.g], used ? '#9babb2' : '#2e222f'));
      b.onclick = () => pick(t.id);
      return b;
    }));
  }
}

function syncInput() {
  if (!q || !model || !boardState) return;
  const byId = new Map((q.tiles ?? []).map((t) => [t.id, t.g]));
  boardState.filled = q.tiles ? model.value().map((id) => byId.get(id)!) : [];
  ($('#go') as HTMLButtonElement).disabled = busy || !model.canSubmit();
  ($('#erase') as HTMLButtonElement).disabled = busy || model.value().length === 0;
  renderTiles();
  repaint();
}

function pick(id: string) {
  if (busy || !model) return;
  model.pick(id);
  syncInput();
}

/* ---------------- the run ---------------- */

let goLabel: { ja: string; en: string } = T.answer;
function questionText() {
  if (!q) return;
  $('#qno').textContent = qLabel(q.index);
  $('#qask').textContent = tr(ASK[q.type]);
  $('#hint').textContent = hintFor(q.type, q.answerLen ?? 0);
}

function showQuestion(next: QuestionView) {
  q = next;
  busy = false;
  if (next._e2e) (window as unknown as { __TEST_ANSWERS__?: unknown }).__TEST_ANSWERS__ = next._e2e;
  model = new InputModel(q.choices ? 'choices' : 'tiles', (q.choices ?? q.tiles ?? []).map((t) => t.id), q.choices ? 1 : q.answerLen ?? 1);
  boardState = { q, filled: [] };
  questionText();
  setCount(q.index);
  setMagnets(run!.history, q.index);
  const go = $('#go') as HTMLButtonElement;
  goLabel = T.answer;
  go.textContent = tr(goLabel);
  go.onclick = () => submit(false);
  $('#erase').hidden = !!q.choices;
  sizeBoard();
  syncInput();
  timer.start(clientRemaining(q.remainingMs, receivedAt, performance.now()));
  syncClock();
}

function syncClock() {
  const src = $('#timerplate .clock');
  mobileClock.textContent = src.textContent;
  mobileClock.className = src.className;
}
setInterval(syncClock, 250);

async function submit(expired: boolean) {
  if (busy || !q || !model || !run) return;
  busy = true;
  timer.stop();
  syncInput();
  const pickVal = q.choices ? { choice: model.value()[0] } : { tiles: model.value() };
  let r: AnswerResult;
  try {
    r = await api.answer(run.runId, q.index, pickVal);
    receivedAt = performance.now();
  } catch (e) {
    busy = false;
    if (expired && !(e instanceof ApiError)) { setTimeout(() => submit(true), 1500); return; }
    say(T.lineDropped);
    syncInput();
    if (e instanceof ApiError && e.status === 409) return boot();
    return;
  }
  const before = run.step;
  run.history.push(r.correct ? 1 : 0);
  run.score = r.score; run.index = q.index + 1;
  setScore(r.score);
  setSlip(q.index, r.pct);
  setTally(run.history.filter((h) => h).length);
  boardState = { q, filled: boardState?.filled ?? [], reveal: { answer: r.answer, mark: r.correct ? 'right' : 'wrong' } };
  repaint();
  setMagnets(run.history, -1);
  if (r.correct) {
    run.step = r.step;
    stage.set(r.step, r.pct);
    say(line(r.step, true));
  } else {
    stage.set(before, r.pct);
    const gloat = MISS[formOf(before)];
    say(expired || r.timeout ? { ja: `時間切れ。${gloat.ja}`, en: `Time's up. ${gloat.en}` } : gloat);
    await wait(reducedMotion() ? 600 : 1100);
    run.step = r.step;
    stage.set(r.step, r.pct);
  }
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
  if (r.done) { run.done = true; return showResults(); }
  showQuestion(r.next!);
}

/* ---------------- intro & results ---------------- */

function boardMode(mode: 'question' | 'title') {
  const q = mode === 'question';
  boardcv.hidden = !q; $('#hint').hidden = !q; $('#qhead').hidden = !q; $('#tally').hidden = !q;
  $('#title').hidden = q; $('#results').hidden = q;
  $('#tiles').hidden = !q; $('#choices').hidden = true; $('#actions').hidden = !q;
  $('#nbextra').hidden = q; $('#notebook').classList.toggle('extra', !q);
}

function showIntro() {
  boardMode('title');
  $('#title').textContent = tr(T.title);
  const r = $('#results');
  r.innerHTML = '';
  for (const t of [T.intro1, T.intro2]) { const d = document.createElement('div'); const p = document.createElement('p'); p.textContent = tr(t); d.append(p); r.append(d); }
  say(INTRO);
  const nb = $('#nbextra');
  nb.innerHTML = `<div class="row"><button type="button" class="pbtn go" id="begin">${tr(T.start)}</button></div>
    <div class="note">${tr(T.keysHelp)}. <a href="/about.html">${tr(T.about)}</a></div>`;
  $('#begin').onclick = () => begin();
  ($('#begin') as HTMLButtonElement).focus({ preventScroll: true });
}

async function begin() {
  ($('#begin') as HTMLButtonElement).disabled = true;
  try {
    run = await api.start();
    receivedAt = performance.now();
  } catch (e) {
    say(e instanceof ApiError && e.status === 503
      ? T.noSet : T.lineDropped);
    ($('#begin') as HTMLButtonElement).disabled = false;
    return;
  }
  enter(run);
}

function enter(r: RunState) {
  $('#date').textContent = dateLabel(r.day);
  setScore(r.score);
  setTally(r.history.filter((h) => h).length);
  stage.set(r.step, 0);
  if (r.done) return showResults();
  boardMode('question');
  say(r.index === 0 ? line(0, true) : T.resume);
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
  say(CLOSING[form]);
  $('#title').textContent = tr(T.afterSchool);
  let stats: Stats | undefined, board: Board | undefined;
  try { [stats, board] = await Promise.all([api.stats(run.day), api.board(run.day)]); } catch { /* shown as empty */ }
  const place = stats?.mine;
  const res = $('#results');
  res.innerHTML = '';
  const left = document.createElement('div');
  left.innerHTML = `<div class="score">${run.score}<small style="font-size:.4em">${tr(T.pts)}</small></div>
    <p class="top">${place ? placeLabel(place) : tr(T.rankUnknown)}</p>
    <p>${senseiLabel(form)}</p>`;
  const hist = document.createElement('canvas');
  drawHistogram(hist, stats?.histogram ?? Array(30).fill(0), run.score);
  const n = document.createElement('p'); n.className = 'muted'; n.textContent = playersLabel(stats?.n ?? 0);
  left.append(n, hist);
  const right = document.createElement('div');
  right.innerHTML = `<p>${tr(T.todaysBoard)}</p>`;
  const ol = document.createElement('ol');
  for (const [rank, e] of (board?.top ?? []).slice(0, 10).entries()) {
    const li = document.createElement('li');
    const name = document.createElement('span'); name.textContent = e.nick;
    const sc = document.createElement('b'); sc.textContent = String(e.score); sc.style.fontWeight = 'normal';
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
  const note = $('#note');
  $('#copy').onclick = async () => {
    const text = shareText(run!.day, run!.history, run!.step, run!.score, place ?? { rank: 1, n: 1, topPct: 100 }, getLang()) + `\n${location.origin}`;
    try { await navigator.clipboard.writeText(text); note.textContent = tr(T.copied); } catch { note.textContent = text; }
  };
  $('#saveimg').onclick = () => {
    const cv = renderCard(document.createElement('canvas'), { day: run!.day, history: run!.history, step: run!.step, score: run!.score, place: place ?? { rank: 1, n: 1, topPct: 100 }, histogram: stats?.histogram ?? [], mine: run!.score }, getLang());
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

$('#erase').onclick = () => { if (!busy) { model?.erase(); syncInput(); } };
document.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
  if (advance && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); advance(); return; }
  if (!model || busy) return;
  if (e.key === 'Backspace') { e.preventDefault(); model.erase(); syncInput(); return; }
  if (e.key === 'Enter') { if (model.canSubmit() && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); submit(false); } return; }
  const id = model.kind === 'choices' ? (/^[1-4]$/.test(e.key) ? model.ids[Number(e.key) - 1] : undefined) : model.keyToId(e.key);
  if (id) { e.preventDefault(); pick(id); }
});
for (const el of [boardcv, $('#tiles'), $('#choices'), $('#scene')]) {
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('dragstart', (e) => e.preventDefault());
}
setInterval(() => { if (boardState && !boardState.reveal && !reducedMotion()) { blinkOn = !blinkOn; repaint(); } }, 500);
addEventListener('resize', () => relayout());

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

async function boot() {
  setLang(getLang());
  staticText();
  $('#date').textContent = dateLabel(dayKey(Date.now()));
  relayout();
  stage.set(0, 0);
  setMagnets([], -1);
  setScore(0);
  showIntro();
}
document.fonts?.ready.then(() => relayout());
boot();
