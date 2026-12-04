import { writeFileSync } from 'node:fs';
import type { Item } from '../shared/types';
import { loadBank } from './check-bank';

export type Overlay = Record<string, { decoys?: string[]; kanji?: string[] }>;

/**
 * The decoy lists of every pick item, bundled into the worker and merged over the copy in D1, so days that
 * were loaded before the lists grew get the new decoys without reloading (and wiping) them.
 */
export function buildOverlay(bank: Item[]): Overlay {
  const out: Overlay = {};
  for (const it of [...bank].sort((a, b) => a.id.localeCompare(b.id))) {
    if (it.type === 'kaki') out[it.id] = { kanji: it.kanji };
    else if (it.type === 'fill' || it.type === 'hub' || it.type === 'radical') out[it.id] = { decoys: it.decoys };
  }
  return out;
}

export const OVERLAY_PATH = new URL('../worker/src/overlay.json', import.meta.url).pathname;

if (import.meta.url === `file://${process.argv[1]}`) {
  const o = buildOverlay(Object.values(loadBank()).flat());
  writeFileSync(OVERLAY_PATH, JSON.stringify(o) + '\n');
  console.log(`overlay: ${Object.keys(o).length} items`);
}
