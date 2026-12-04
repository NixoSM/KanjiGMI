import { existsSync, readFileSync } from 'node:fs';

/** Days placed by hand (date → item ids in question order), from content/pins.json. */
export type Pins = Record<string, string[]>;

export function loadPins(): Pins {
  const p = new URL('../content/pins.json', import.meta.url).pathname;
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
}
