import { readFileSync, writeFileSync } from 'node:fs';
import type { Item, QType } from '../shared/types';

export interface CheckCtx {
  readings: Map<string, Set<string>>;
  /** approximate band 1..8 for a kanji; undefined for kana etc. */
  level: (ch: string) => number | undefined;
  hasGlyph: (ch: string) => boolean;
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

function checkReading(word: string, answer: string, decoys: string[], ctx: CheckCtx, errs: string[], warn: (s: string) => void) {
  if (!HIRA.test(answer)) errs.push(`answer ${answer} must be hiragana`);
  const need = Math.max(10, answer.length + 4) - answer.length;
  if (decoys.length < need) errs.push(`needs ≥${need} kana decoys, has ${decoys.length}`);
  for (const d of decoys) if (!HIRA.test(d) || [...d].length !== 1) errs.push(`decoy ${d} must be one hiragana`);
  const known = ctx.readings.get(word);
  if (!known) { warn(`WARN missing ${word} (reading not dictionary-checked)`); return; }
  if (!known.has(answer)) errs.push(`reading ${answer} is not a known reading of ${word} (${[...known].join('/')})`);
  const pool = [...answer, ...decoys];
  for (const r of known) if (r !== answer && [...r].length === [...answer].length && multisetHas(pool, r)) errs.push(`tiles also spell ${r}, another reading of ${word}`);
}

export function checkItem(it: Item, ctx: CheckCtx, warn: (s: string) => void = () => {}): string[] {
  const errs: string[] = [];
  if (!/^b[1-8]-\d{3}$/.test(it.id)) errs.push(`bad id ${it.id}`);
  const types: QType[] = ['yomi', 'bunyomi', 'kaki', 'hub'];
  if (!types.includes(it.type)) errs.push(`bad type ${it.type}`);
  if (it.type === 'yomi') {
    if (it.prompt.includes('□') || !KANJI.test(it.prompt)) errs.push('yomi prompt must contain kanji and no □');
    checkReading(it.prompt, it.answer, it.decoys, ctx, errs, warn);
  } else if (it.type === 'bunyomi') {
    const t = it.target;
    if (!t || t[0] < 0 || t[1] > [...it.prompt].length || t[0] >= t[1]) errs.push('target out of range');
    else checkReading([...it.prompt].slice(t[0], t[1]).join(''), it.answer, it.decoys, ctx, errs, warn);
  } else if (it.type === 'kaki') {
    if (!HIRA.test(it.prompt)) errs.push('kaki prompt must be hiragana');
    if (it.decoys.length !== 3) errs.push('kaki needs exactly 3 decoys');
    const known = ctx.readings.get(it.answer);
    if (!known) warn(`WARN missing ${it.answer}`);
    else if (!known.has(it.prompt)) errs.push(`${it.answer} does not read ${it.prompt}`);
    for (const d of it.decoys) {
      if (d === it.answer) errs.push(`decoy equals answer`);
      if (ctx.readings.get(d)?.has(it.prompt)) errs.push(`decoy ${d} is also a valid spelling of ${it.prompt}`);
    }
  } else if (it.type === 'hub') {
    const hub = it.hub ?? [];
    if (hub.length !== 4 || hub.some((h) => h.split('□').length !== 2)) errs.push('hub needs 4 compounds with one □ each');
    if ([...it.answer].length !== 1 || !isKanji(it.answer)) errs.push('hub answer must be one kanji');
    for (const h of hub) if (!ctx.readings.has(h.replace('□', it.answer))) errs.push(`${h.replace('□', it.answer)} is not a dictionary word`);
    if (it.decoys.length !== 7) errs.push('hub needs 7 decoys');
    for (const d of it.decoys) {
      const n = hub.filter((h) => ctx.readings.has(h.replace('□', d))).length;
      if (d === it.answer || n > 1) errs.push(`decoy ${d} completes ${n} compounds`);
    }
  }
  const all = [it.prompt, it.answer, ...it.decoys, ...(it.hub ?? [])].join('');
  for (const ch of new Set(all)) if (!ctx.hasGlyph(ch)) errs.push(`no glyph for ${ch}`);
  const graded = it.type === 'bunyomi' && it.target ? [...it.prompt].slice(...it.target).join('') : [it.prompt, it.answer, ...(it.hub ?? [])].join('');
  const kanji = [...new Set(graded)].filter(isKanji);
  const lv = Math.max(0, ...kanji.map((k) => ctx.level(k) ?? 8));
  if (lv > it.band + 1) errs.push(`hardest kanji level ${lv} is above band ${it.band}`);
  else if (lv && lv < it.band - 2) warn(`WARN easy kanji (level ${lv}) for band ${it.band}: difficulty must come from the word`);
  return errs;
}

export function checkBank(bands: Record<number, Item[]>, ctx: CheckCtx) {
  const errors: string[] = [], warnings: string[] = [], seen = new Set<string>(), counts: Record<number, number> = {};
  for (const [b, items] of Object.entries(bands)) {
    counts[+b] = items.length;
    for (const it of items) {
      if (seen.has(it.id)) errors.push(`${it.id}: duplicate id ${it.id}`);
      seen.add(it.id);
      if (it.band !== +b || !it.id.startsWith(`b${b}-`)) errors.push(`${it.id}: band ${it.band} in band${b}.json`);
      for (const e of checkItem(it, ctx, (w) => warnings.push(`${it.id}: ${w}`))) errors.push(`${it.id}: ${e}`);
    }
  }
  return { errors, warnings, counts };
}

export function reviewSheet(bands: Record<number, Item[]>, warnings: string[]): string {
  const lines = ['# Bank review sheet', '', 'One line per item. Skim for unnatural words, wrong readings, or decoys that are also right.', ''];
  for (const [b, items] of Object.entries(bands)) {
    lines.push(`## Band ${b}`, '');
    for (const it of items) {
      const q = it.type === 'hub' ? it.hub!.join(' ') : it.type === 'bunyomi' ? it.prompt.slice(0, it.target![0]) + '【' + it.prompt.slice(...it.target!) + '】' + it.prompt.slice(it.target![1]) : it.prompt;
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadReadings } = await import('./ipadic');
  const { loadLevels } = await import('./kanji-levels');
  const { loadFont, hasGlyph } = await import('./raster');
  const font = loadFont(), levels = loadLevels();
  const bands = loadBank();
  const r = checkBank(bands, { readings: loadReadings(), level: (c) => levels.get(c), hasGlyph: (c) => hasGlyph(font, c) });
  writeFileSync(new URL('../content/review.md', import.meta.url).pathname, reviewSheet(bands, r.warnings));
  for (let b = 1; b <= 8; b++) console.log(`band ${b}: ${r.counts[b]}/${TARGETS[b as 1]}`);
  for (const e of r.errors) console.log('ERROR', e);
  console.log(`${r.errors.length} errors, ${r.warnings.length} warnings (see content/review.md)`);
  const short = Object.entries(TARGETS).some(([b, n]) => r.counts[+b] < n);
  process.exit(r.errors.length || short ? 1 : 0);
}
