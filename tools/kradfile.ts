import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const CACHE = new URL('./.cache/bushu/', import.meta.url).pathname;
// RADKFILE/KRADFILE (EDRDG, CC BY-SA 4.0), as packaged by @johnmorrisdotca/bushu (MIT code, data under EDRDG's licence).
const TGZ = 'https://registry.npmjs.org/@johnmorrisdotca/bushu/-/bushu-1.1.2.tgz';

/** kanji → the shapes of its components (stand-ins such as 汁 turned back into 氵). */
export function loadComponents(): Map<string, Set<string>> {
  if (!existsSync(CACHE + 'package/dist/data/radkfile.data.js')) {
    mkdirSync(CACHE, { recursive: true });
    execFileSync('curl', ['-sfL', '-o', CACHE + 'bushu.tgz', TGZ]);
    execFileSync('tar', ['xzf', CACHE + 'bushu.tgz', '-C', CACHE]);
  }
  // Read the package's data as text; its code is never run.
  const data = readFileSync(CACHE + 'package/dist/data/radkfile.data.js', 'utf8');
  const forms = readFileSync(CACHE + 'package/dist/forms.js', 'utf8');
  const start = forms.indexOf('export const RADICAL_FORMS');
  const table = forms.slice(start, forms.indexOf('};', start));
  const shapeOf = new Map<string, string>();
  for (const m of table.matchAll(/^\s*"?([^\s":/]+)"?:\s*"([^"]+)"/gmu)) shapeOf.set(m[1], m[2]);
  const out = new Map<string, Set<string>>();
  for (const m of data.matchAll(/\{ radical: "([^"]+)", strokes: \d+, kanji: "([^"]+)" \}/gu)) {
    const shape = shapeOf.get(m[1]) ?? m[1];
    for (const k of m[2]) { const s = out.get(k) ?? new Set<string>(); s.add(shape); out.set(k, s); }
  }
  if (out.size < 6000) throw new Error(`RADKFILE parse looks wrong: ${out.size} kanji`);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const m = loadComponents();
  console.log(m.size, [...(m.get('海') ?? [])].join(' '), '|', [...(m.get('樹') ?? [])].join(' '));
}
