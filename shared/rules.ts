import type { Form, QType } from './types';

export const BANDS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8] as const;
export const GRACE_MS = 3000;

/** The day rolls over at 04:00 JST (UTC+9). */
export function dayKey(t: number): string {
  return new Date(t + (9 - 4) * 3600_000).toISOString().slice(0, 10);
}

export function limitSec(band: number, type: QType): number {
  return (band <= 4 ? 90 : 120) + (type === 'bunyomi' ? 30 : 0);
}

/** 10×band for a correct answer, plus up to 50% more inside the first third of the time. */
export function scoreFor(band: number, elapsedMs: number, limit: number): number {
  const third = (limit * 1000) / 3;
  const bonus = elapsedMs < third ? Math.round(5 * band * (1 - elapsedMs / third)) : 0;
  return 10 * band + bonus;
}

export function nextStep(step: number, correct: boolean): number {
  return correct ? Math.min(19, step + 1) : Math.max(0, step - 1);
}

export function formOf(step: number): Form {
  return step < 4 ? 'kind' : step < 8 ? 'smug' : step < 12 ? 'angry' : step < 16 ? 'scary' : step < 19 ? 'ascended' : 'void';
}
