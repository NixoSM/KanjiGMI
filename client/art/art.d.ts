export interface Rect { x: number; y: number; w: number; h: number; c: string }
export const DATA: { base: string[]; poses: Record<string, { back: string[]; front: string[] | null }> };
export function compose(step: number, frame: 0 | 1): { grid: (string | null)[][]; form: string; k: number };
