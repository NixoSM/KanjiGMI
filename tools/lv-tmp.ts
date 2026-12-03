import { readFileSync } from 'node:fs';
import { loadReadings } from './ipadic';
import { loadLevels } from './kanji-levels';
const r = loadReadings(), l = loadLevels();
const out: string[] = [];
for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
  const [w, rd] = line.trim().split(/\s+/);
  const lv = Math.max(...[...w].filter((c) => /[㐀-鿿]/.test(c)).map((c) => l.get(c) ?? 8));
  const k = r.get(w); out.push(`${lv} ${w} ${rd} ${k ? (k.has(rd) ? 'ok' : 'BAD:' + [...k].join('/')) : 'MISSING'}`);
}
console.log(out.sort().join('\n'));
