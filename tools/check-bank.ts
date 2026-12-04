import { readFileSync, writeFileSync } from 'node:fs';
import type { Item, QType } from '../shared/types';
import { otherSpellings, PICK_DECOYS, KAKI_KANJI, MIN_RADICAL_DECOYS } from './compile-bank';
import { RADICAL_FORMS, isRadicalSlot } from '../shared/radicals';
import { yojiTiles, FORMATS, YOJI_PER_DAY, BANDS, dayOk } from '../shared/rules';
import type { Pins } from './pins';

export interface CheckCtx {
  readings: Map<string, Set<string>>;
  /** approximate band 1..8 for a kanji; undefined for kana etc. */
  level: (ch: string) => number | undefined;
  hasGlyph: (ch: string) => boolean;
  /** kanji → its components as shapes (from RADKFILE/KRADFILE) */
  components: Map<string, Set<string>>;
}

export const TARGETS = { 1: 60, 2: 60, 3: 60, 4: 60, 5: 90, 6: 90, 7: 90, 8: 90 } as const;
const HIRA = /^[ぁ-ゖー]+$/;
const KANJI = /[㐀-鿿々]/;
const isKanji = (ch: string) => KANJI.test(ch);

function multisetHas(pool: string[], word: string): boolean {
  const left = [...pool];
  for (const ch of word) { const i = left.indexOf(ch); if (i < 0) return false; left.splice(i, 1); }
  return true;
}

function checkReading(word: string, answer: string, decoys: string[], ctx: CheckCtx, errs: string[], warn: (s: string) => void, answers: string[] = [answer], okuri = '', wrong: string[] = []) {
  if (!HIRA.test(answer)) errs.push(`answer ${answer} must be hiragana`);
  const need = Math.max(10, answer.length + 4) - answer.length;
  if (decoys.length < need) errs.push(`needs ≥${need} kana decoys, has ${decoys.length}`);
  for (const d of decoys) if (!HIRA.test(d) || [...d].length !== 1) errs.push(`decoy ${d} must be one hiragana`);
  const known = ctx.readings.get(word);
  if (!known) { warn(`WARN missing ${word} (reading not dictionary-checked)`); return; }
  if (okuri && !word.endsWith(okuri)) errs.push(`${word} does not end with its okurigana ${okuri}`);
  // the first answer must be in the dictionary; a further accepted reading it lacks (おもんぱかる) is only a warning
  answers.forEach((a, i) => { if (!known.has(a + okuri)) (i ? warn : (m: string) => errs.push(m))(`reading ${a + okuri} is not a known reading of ${word} (${[...known].join('/')})`); });
  const pool = [...answer, ...decoys];
  for (const full of known) {
    if (okuri && !full.endsWith(okuri)) continue;
    if (wrong.includes(full)) continue;
    const r = okuri ? full.slice(0, -okuri.length) : full;
    if (!answers.includes(r) && [...r].length === [...answer].length && multisetHas(pool, r)) errs.push(`tiles also spell ${r}, another reading of ${word}`);
  }
}

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

export function checkItem(it: Item, ctx: CheckCtx, warn: (s: string) => void = () => {}, scored = false): string[] {
  const errs: string[] = [];
  if (!/^b[1-8]-\d{3}$/.test(it.id)) errs.push(`bad id ${it.id}`);
  const types: QType[] = ['yomi', 'bunyomi', 'slice', 'match', 'kaki', 'fill', 'hub', 'radical', 'explode', 'yoji'];
  if (!types.includes(it.type)) errs.push(`bad type ${it.type}`);
  const answers = it.answers ?? [it.answer];
  if (it.type === 'yomi' || it.type === 'slice') {
    if (it.prompt.includes('□') || !KANJI.test(it.prompt)) errs.push(`${it.type} prompt must contain kanji and no □`);
    const stem = [...it.prompt].slice(0, [...it.prompt].length - [...(it.okuri ?? '')].length);
    if (it.type === 'slice' && (stem.length < 1 || stem.length > 3 || !stem.every(isKanji) || (stem.length === 1 && !it.okuri))) errs.push('slice word must be 2–3 kanji, or kanji with okurigana');
    if (it.sides && it.sides.length !== [...it.prompt].length) errs.push('slice sides must name one side per character');
    checkReading(it.prompt, it.answer, it.decoys, ctx, errs, warn, answers, it.okuri, it.wrong);
  } else if (it.type === 'bunyomi') {
    const t = it.target;
    if (!t || t[0] < 0 || t[1] > [...it.prompt].length || t[0] >= t[1]) errs.push('target out of range');
    else checkReading([...it.prompt].slice(t[0], t[1]).join(''), it.answer, it.decoys, ctx, errs, warn, answers, it.okuri, it.wrong);
  } else if (it.type === 'match') {
    const pairs = it.pairs ?? [];
    if (it.band > 6) errs.push('match is only used in bands 1–6'); // placed at Q1–Q8 by dayOk; rarer ateji are fine there
    if (pairs.length !== 3) errs.push('match needs 3 pairs');
    if (new Set(pairs.map((p) => p[0])).size !== pairs.length || new Set(pairs.map((p) => p[1])).size !== pairs.length) errs.push('match words and readings must be distinct');
    for (const [w, r] of pairs) {
      if (!HIRA.test(r)) errs.push(`match reading ${r} must be hiragana`);
      const known = ctx.readings.get(w);
      if (!known) warn(`WARN missing ${w}`);
      else if (!known.has(r)) errs.push(`${w} does not read ${r}`);
      for (const [w2, r2] of pairs) if (w2 !== w && ctx.readings.get(w)?.has(r2)) errs.push(`${w} also reads ${r2}`);
    }
  } else if (it.type === 'kaki') {
    if (!HIRA.test(it.prompt)) errs.push('kaki prompt must be hiragana');
    if (!it.context || !it.context.includes('―')) errs.push('kaki needs a context phrase with ―');
    if (it.decoys.length !== 4) errs.push('kaki needs exactly 4 decoys');
    const known = ctx.readings.get(it.answer);
    if (!known) warn(`WARN missing ${it.answer}`);
    else if (!known.has(it.prompt)) errs.push(`${it.answer} does not read ${it.prompt}`);
    const kanji = it.kanji ?? [];
    if (kanji.length !== KAKI_KANJI || new Set(kanji).size !== kanji.length) errs.push(`kaki needs ${KAKI_KANJI} distinct decoy kanji`);
    for (const k of kanji) if ([...k].length !== 1 || it.answer.includes(k)) errs.push(`tile ${k} must be one kanji not in the answer`);
    for (const w of otherSpellings([...it.answer, ...kanji], [...it.answer].length, it.prompt, it.answer, ctx.readings)) errs.push(`tiles also spell ${w} (${it.prompt})`);
    for (const d of it.decoys) {
      if (d === it.answer) errs.push('decoy equals answer');
      const dk = ctx.readings.get(d);
      if (dk && !dk.has(it.prompt)) errs.push(`decoy ${d} is a word that does not read ${it.prompt}`);
    }
  } else if (it.type === 'fill') {
    if (it.prompt.split('□').length !== 2) errs.push('fill needs exactly one □');
    if (it.decoys.length !== PICK_DECOYS || new Set(it.decoys).size !== PICK_DECOYS) errs.push(`fill needs ${PICK_DECOYS} distinct decoys`);
    const word = it.prompt.replace('□', it.answer), known = ctx.readings.get(word);
    if (!known) warn(`WARN missing ${word}`);
    else if (!it.reading || !known.has(it.reading)) errs.push(`${word} does not read ${it.reading}`);
    for (const d of it.decoys) if (d === it.answer || ctx.readings.has(it.prompt.replace('□', d))) errs.push(`decoy ${d} also fills the box`);
  } else if (it.type === 'hub') {
    const hub = it.hub ?? [];
    if ((hub.length !== 4 && hub.length !== 8) || hub.some((h) => h.split('□').length !== 2)) errs.push('hub needs 4 or 8 compounds with one □ each');
    if ([...it.answer].length !== 1 || !isKanji(it.answer)) errs.push('hub answer must be one kanji');
    for (const h of hub) if (!ctx.readings.has(h.replace('□', it.answer))) errs.push(`${h.replace('□', it.answer)} is not a dictionary word`);
    if (it.decoys.length !== PICK_DECOYS || new Set(it.decoys).size !== PICK_DECOYS) errs.push(`hub needs ${PICK_DECOYS} distinct decoys`);
    for (const d of it.decoys) {
      const n = hub.filter((h) => ctx.readings.has(h.replace('□', d))).length;
      if (d === it.answer || n > 1) errs.push(`decoy ${d} completes ${n} compounds`);
    }
  } else if (it.type === 'radical') {
    const parts = it.parts ?? [], wholes = it.wholes ?? [];
    if (parts.length !== 4 || wholes.length !== 4) errs.push('radical needs 4 whole:part pairs');
    if (it.decoys.length < MIN_RADICAL_DECOYS || it.decoys.length > PICK_DECOYS || new Set(it.decoys).size !== it.decoys.length) errs.push(`radical needs ${MIN_RADICAL_DECOYS}–${PICK_DECOYS} distinct decoys`);
    if (isRadicalSlot(it.slot)) {
      const pool = RADICAL_FORMS[it.slot];
      for (const d of [it.answer, ...it.decoys]) if (!pool[d]) errs.push(`${d} is not a ${it.slot} radical (shared/radicals.ts)`);
    }
    wholes.forEach((w) => {
      const c = ctx.components.get(w);
      if (!c) warn(`WARN no components for ${w}`);
      else if (!c.has(it.answer)) errs.push(`${w} does not contain ${it.answer}`);
    });
    for (const p of new Set(parts)) {
      const pc = ctx.components.get(p);
      if (!pc) { warn(`WARN no components for part ${p}`); continue; }
      for (const d of it.decoys) {
        const want = new Set([...pc, d]);
        for (const [k, kc] of ctx.components) if (sameSet(kc, want)) { errs.push(`decoy ${d} + ${p} makes ${k}`); break; }
      }
    }
  } else if (it.type === 'yoji') {
    const word = [...it.prompt], blanks = it.blanks ?? [], kanji = it.kanji ?? [];
    if (word.length !== 4 || !word.every(isKanji)) errs.push('yoji word must be four kanji');
    if (!blanks.length || blanks.some((b) => b < 0 || b > 3) || new Set(blanks).size !== blanks.length) errs.push('yoji blanks must be distinct positions 0–3');
    if (it.answer !== blanks.map((b) => word[b]).join('')) errs.push('yoji answer must be the blank characters in order');
    const known = ctx.readings.get(it.prompt);
    if (!known) warn(`WARN missing ${it.prompt}`);
    else if (!it.reading || !known.has(it.reading)) errs.push(`${it.prompt} does not read ${it.reading}`);
    if (kanji.length < yojiTiles(blanks.length) - blanks.length || new Set(kanji).size !== kanji.length) errs.push(`yoji needs at least ${yojiTiles(blanks.length) - blanks.length} distinct decoy kanji`);
    for (const k of kanji) if ([...k].length !== 1 || !isKanji(k) || word.includes(k)) errs.push(`yoji decoy ${k} must be one kanji not in the word`);
  } else if (it.type === 'explode') {
    if ([...it.prompt].length !== 2 || ![...it.prompt].every(isKanji)) errs.push('explode word must be two kanji');
    if ((it.parts ?? []).length < 3) errs.push('explode needs at least 3 pieces');
    if (!it.split || it.split < 1 || it.split >= (it.parts ?? []).length) errs.push('explode pieces must be split between the two kanji with |');
    checkReading(it.prompt, it.answer, it.decoys, ctx, errs, warn, answers);
  }
  const all = [it.prompt, it.answer, ...it.decoys, ...(it.kanji ?? []), ...(it.hub ?? []), ...(it.parts ?? []), ...(it.wholes ?? []), ...(it.pairs ?? []).flat(), it.context ?? ''].join('');
  for (const ch of new Set(all)) if (!ctx.hasGlyph(ch)) errs.push(`no glyph for ${ch}`);
  const graded = it.type === 'bunyomi' && it.target ? [...it.prompt].slice(...it.target).join('')
    : it.type === 'radical' ? (it.wholes ?? []).join('')
    : [it.prompt, it.answer, ...(it.hub ?? []), ...(it.pairs ?? []).map((p) => p[0])].join('');
  const kanji = [...new Set(graded)].filter(isKanji);
  const lv = Math.max(0, ...kanji.map((k) => ctx.level(k) ?? 8));
  // a hand-placed (pinned) item has its slot chosen by the difficulty score, not by its kanji grades
  if (scored) return errs;
  if (lv > it.band + 1) errs.push(`hardest kanji level ${lv} is above band ${it.band}`);
  else if (lv && lv < it.band - 2) warn(`WARN easy kanji (level ${lv}) for band ${it.band}: difficulty must come from the word`);
  return errs;
}

export function checkBank(bands: Record<number, Item[]>, ctx: CheckCtx, pinned: Set<string> = new Set()) {
  const errors: string[] = [], warnings: string[] = [], seen = new Set<string>(), counts: Record<number, number> = {};
  for (const [b, items] of Object.entries(bands)) {
    counts[+b] = items.length;
    for (const it of items) {
      if (seen.has(it.id)) errors.push(`${it.id}: duplicate id ${it.id}`);
      seen.add(it.id);
      if (it.band !== +b || !it.id.startsWith(`b${b}-`)) errors.push(`${it.id}: band ${it.band} in band${b}.json`);
      for (const e of checkItem(it, ctx, (w) => warnings.push(`${it.id}: ${w}`), pinned.has(it.id))) errors.push(`${it.id}: ${e}`);
    }
    const kinds = new Set(items.map((i) => i.type)).size;
    if (kinds < 5) errors.push(`band ${b}: only ${kinds} types (needs at least 5)`);
  }
  return { errors, warnings, counts };
}

export function reviewSheet(bands: Record<number, Item[]>, warnings: string[]): string {
  const lines = ['# Bank review sheet', '', 'One line per item. Skim for unnatural words, wrong readings, or decoys that are also right.', ''];
  for (const [b, items] of Object.entries(bands)) {
    lines.push(`## Band ${b}`, '');
    for (const it of items) {
      const q = it.type === 'hub' ? it.hub!.join(' ')
        : it.type === 'bunyomi' ? it.prompt.slice(0, it.target![0]) + '【' + it.prompt.slice(...it.target!) + '】' + it.prompt.slice(it.target![1])
        : it.type === 'match' ? it.pairs!.map((p) => p.join('=')).join(' ')
        : it.type === 'kaki' ? `${it.prompt} 「${it.context}」 ⚑ check the phrase excludes every decoy`
        : it.type === 'fill' ? `${it.prompt} (${it.reading})`
        : it.type === 'radical' ? `${it.slot} ${it.wholes!.join(' ')}`
        : it.type === 'explode' ? `${it.prompt} = ${it.parts!.join('+')}`
        : it.prompt;
      const w = warnings.filter((x) => x.startsWith(it.id + ':')).map((x) => x.slice(it.id.length + 2));
      lines.push(`- ${it.id} [${it.type}] ${q} → **${it.answer}** (decoys: ${it.decoys.join(' ')})${w.length ? ' ⚠ ' + w.join('; ') : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function loadBank(dir = new URL('../content/bank/', import.meta.url).pathname): Record<number, Item[]> {
  const out: Record<number, Item[]> = {};
  for (let b = 1; b <= 8; b++) out[b] = JSON.parse(readFileSync(`${dir}band${b}.json`, 'utf8'));
  return out;
}

/**
 * A hand-placed day is held to more than the generated ones: 20 questions, every format at least
 * once, 2–3 四字熟語, and the generated days' order rules (`dayOk`).
 */
export function checkPinnedDays(pins: Pins, byId: Map<string, Item>, dayOk: (t: QType[]) => boolean): string[] {
  const out: string[] = [];
  for (const [day, ids] of Object.entries(pins)) {
    const items = ids.map((id) => byId.get(id));
    if (items.some((i) => !i)) { out.push(`${day}: unknown item ${ids.filter((id) => !byId.has(id)).join(' ')}`); continue; }
    const types = items.map((i) => i!.type);
    if (ids.length !== BANDS.length) out.push(`${day}: ${ids.length} questions, not ${BANDS.length}`);
    const missing = FORMATS.filter((f) => !types.includes(f));
    if (missing.length) out.push(`${day}: missing format(s) ${missing.join(', ')}`);
    const yoji = types.filter((t) => t === 'yoji').length;
    if (yoji < YOJI_PER_DAY[0] || yoji > YOJI_PER_DAY[1]) out.push(`${day}: ${yoji} 四字熟語, not ${YOJI_PER_DAY.join('–')}`);
    if (!dayOk(types)) out.push(`${day}: breaks the day rules (same format twice in a row, too few readings after Q9, or matching after Q8)`);
    if (new Set(ids).size !== ids.length) out.push(`${day}: an item appears twice`);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadReadings } = await import('./ipadic');
  const { loadLevels } = await import('./kanji-levels');
  const { loadFont, hasGlyph } = await import('./raster');
  const { loadComponents } = await import('./kradfile');
  const font = loadFont(), levels = loadLevels();
  const bands = loadBank();
  const { loadPins } = await import('./pins');
  const pinned = new Set(Object.values(loadPins()).flat());
  const r = checkBank(bands, { readings: loadReadings(), level: (c) => levels.get(c), hasGlyph: (c) => hasGlyph(font, c), components: loadComponents() }, pinned);
  r.errors.push(...checkPinnedDays(loadPins(), new Map(Object.values(bands).flat().map((i) => [i.id, i])), dayOk));
  writeFileSync(new URL('../content/review.md', import.meta.url).pathname, reviewSheet(bands, r.warnings));
  for (let b = 1; b <= 8; b++) console.log(`band ${b}: ${r.counts[b]}/${TARGETS[b as 1]}`);
  for (const e of r.errors) console.log('ERROR', e);
  console.log(`${r.errors.length} errors, ${r.warnings.length} warnings (see content/review.md)`);
  const short = Object.entries(TARGETS).some(([b, n]) => r.counts[+b] < n);
  process.exit(r.errors.length || short ? 1 : 0);
}
