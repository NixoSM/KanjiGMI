import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const PATH = new URL('./.cache/kanji.json', import.meta.url).pathname;
const URL_ = 'https://raw.githubusercontent.com/davidluzgouveia/kanji-data/master/kanji.json';

/**
 * Approximate difficulty band (1..8) per kanji. Internal only.
 * school grade 1-2 → 1, 3-4 → 2, 5-6 → 3; secondary jōyō split into 4/5/6 by frequency;
 * jinmeiyō → 7; anything else → 8.
 */
export function loadLevels(): Map<string, number> {
  if (!existsSync(PATH)) {
    mkdirSync(new URL('./.cache/', import.meta.url).pathname, { recursive: true });
    execFileSync('curl', ['-sfL', '-o', PATH, URL_]);
  }
  const data: Record<string, { grade: number | null; freq: number | null }> = JSON.parse(readFileSync(PATH, 'utf8'));
  const out = new Map<string, number>();
  const secondary: [string, number][] = [];
  for (const [k, v] of Object.entries(data)) {
    const g = v.grade;
    if (g && g <= 6) out.set(k, Math.ceil(g / 2));
    else if (g === 8) secondary.push([k, v.freq ?? 99999]);
    else if (g === 9 || g === 10) out.set(k, 7);
  }
  secondary.sort((a, b) => a[1] - b[1]);
  secondary.forEach(([k], i) => out.set(k, 4 + Math.floor((i * 3) / secondary.length)));
  return out; // missing → caller treats as 8
}

/** kanji → its on'yomi in hiragana (jōyō only: old-form jinmeiyō variants look odd as decoys), for homophone decoys. */
export function loadOnyomi(): Map<string, string[]> {
  loadLevels(); // makes sure the data is cached
  const data: Record<string, { grade: number | null; readings_on: string[] }> = JSON.parse(readFileSync(PATH, 'utf8'));
  const out = new Map<string, string[]>();
  for (const [k, v] of Object.entries(data)) if (v.grade && v.grade <= 8) out.set(k, v.readings_on.map((o) => o.replace(/[.-]/g, '')));
  return out;
}
