import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { loadFont, buildAtlas, writeAtlas, hasGlyph } from './raster';
import type { Item } from '../shared/types';
import { RADICAL_HOSTS } from '../shared/radicals';

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCharCode(a + i));
export const BASE_CHARS = [
  ...range(0x3041, 0x3096), ...range(0x30a1, 0x30fa), ...'ー々〆ヶ、。「」『』（）・…？！□〜―',
];

export function bankChars(dir = new URL('../content/bank/', import.meta.url).pathname): string[] {
  if (!existsSync(dir)) return [];
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    for (const it of JSON.parse(readFileSync(dir + f, 'utf8')) as Item[]) {
      for (const s of [it.prompt, it.answer, ...it.decoys, ...(it.kanji ?? []), ...(it.hub ?? []), ...(it.parts ?? []), ...(it.wholes ?? []), ...(it.pairs ?? []).flat(), it.context ?? '', it.reading ?? '']) for (const ch of s) out.add(ch);
    }
  }
  return [...out];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const font = loadFont();
  // every radical's host, so tiles can show a radical the way it looks inside a kanji
  const hosts = Object.values(RADICAL_HOSTS).flatMap((m) => Object.values(m));
  const chars = [...new Set([...BASE_CHARS, ...bankChars(), ...hosts])].filter((c) => hasGlyph(font, c));
  const atlas = buildAtlas(font, chars);
  writeAtlas(atlas, new URL('../worker/src/atlas.json', import.meta.url).pathname);
  console.log(`atlas: ${Object.keys(atlas).length} glyphs`);
}
