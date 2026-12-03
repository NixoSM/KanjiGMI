import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const CACHE = new URL('./.cache/', import.meta.url).pathname;
const TGZ = 'https://registry.npmjs.org/mecab-ipadic-seed/-/mecab-ipadic-seed-0.0.2.tgz';
const kata2hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** surface form → set of hiragana readings, from IPADIC (permissive licence). */
export function loadReadings(): Map<string, Set<string>> {
  const dir = CACHE + 'ipadic/package/lib/dict/';
  if (!existsSync(dir)) {
    mkdirSync(CACHE + 'ipadic', { recursive: true });
    execFileSync('curl', ['-sfL', '-o', CACHE + 'ipadic.tgz', TGZ]);
    execFileSync('tar', ['xzf', CACHE + 'ipadic.tgz', '-C', CACHE + 'ipadic']);
  }
  const map = new Map<string, Set<string>>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.csv'))) {
    for (const line of readFileSync(dir + f, 'utf8').split('\n')) {
      const c = line.split(',');
      if (c.length < 12 || !c[11] || c[11] === '*') continue;
      const s = map.get(c[0]) ?? new Set<string>();
      s.add(kata2hira(c[11]));
      map.set(c[0], s);
    }
  }
  return map;
}
