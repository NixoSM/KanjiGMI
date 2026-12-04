import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildOverlay, OVERLAY_PATH } from '../tools/overlay';
import { loadBank } from '../tools/check-bank';

describe('overlay', () => {
  it('matches the bank (run `npm run overlay` after compiling the bank)', () => {
    expect(JSON.parse(readFileSync(OVERLAY_PATH, 'utf8'))).toEqual(buildOverlay(Object.values(loadBank()).flat()));
  });
  it('carries kanji tiles for kaki and decoys for the picks only', () => {
    const o = buildOverlay([
      { id: 'b1-001', band: 1, type: 'kaki', prompt: 'き', answer: '木', decoys: ['気'], kanji: ['気'] },
      { id: 'b1-002', band: 1, type: 'fill', prompt: '□', answer: '木', decoys: ['気'] },
      { id: 'b1-003', band: 1, type: 'yomi', prompt: '木', answer: 'き', decoys: ['け'] },
    ]);
    expect(o).toEqual({ 'b1-001': { kanji: ['気'] }, 'b1-002': { decoys: ['気'] } });
  });
});
