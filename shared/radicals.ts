import type { Slot } from './types';

/**
 * Radicals by where they usually sit, each with the character drawn for it: its own radical form
 * where Unicode has one (⺮ for 竹 on top, 糹 for 糸 on the left, ⻖ for 阝), otherwise the plain
 * character, squeezed into the radical's place. Decoys for a radical question come only from
 * radicals of the same position (Nicola, 2026-12-04).
 */
export const RADICAL_FORMS: Record<'left' | 'right' | 'top' | 'bottom', Record<string, string>> = {
  left: {
    亻: '亻', 氵: '氵', 扌: '扌', 忄: '忄', 彳: '彳', 木: '木', 糸: '糹', 言: '訁', 金: '金', 口: '口',
    日: '日', 月: '⺼', 目: '目', 女: '女', 土: '土', 石: '石', 禾: '禾', 衤: '衤', 礻: '礻', 犭: '犭',
    阝: '⻖', 足: '⻊', 車: '車', 馬: '馬', 食: '飠', 貝: '貝', 弓: '弓', 歹: '歹', 耳: '耳', 米: '米',
    虫: '虫', 冫: '冫', 王: '⺩', 牛: '牜', 子: '子', 山: '山', 巾: '巾', 酉: '酉', 火: '火', 方: '方',
    舟: '舟', 魚: '魚', 骨: '骨', 片: '片', 矢: '矢', 革: '革', 立: '立', 角: '角', 歯: '歯',
  },
  right: {
    刂: '刂', 頁: '頁', 阝: '⻏', 攵: '攵', 欠: '欠', 力: '力', 彡: '彡', 隹: '隹', 殳: '殳', 斤: '斤',
    寸: '寸', 卩: '卩', 見: '見', 鳥: '鳥', 斗: '斗', 戈: '戈',
  },
  top: {
    艹: '艹', 宀: '宀', 竹: '⺮', 雨: '⻗', 穴: '穴', 亠: '亠', 冖: '冖', 癶: '癶', 罒: '罒', 耂: '耂',
    爫: '爫', 人: '𠆢', 日: '日', 田: '田', 士: '士', 夂: '夂', 立: '立', 西: '覀', 羊: '⺷', 大: '大',
    白: '白',
  },
  bottom: {
    心: '心', 灬: '灬', 皿: '皿', 儿: '儿', 貝: '貝', 女: '女', 木: '木', 土: '土', 大: '大', 口: '口',
    衣: '衣', 手: '手', 力: '力', 糸: '糸', 石: '石',
  },
};

export type RadicalSlot = keyof typeof RADICAL_FORMS;
export const isRadicalSlot = (s: Slot | undefined): s is RadicalSlot => !!s && s in RADICAL_FORMS;
/** The atlas key of a radical drawn for this position (a bitmap only; the key never leaves the worker). */
export const radicalKey = (slot: RadicalSlot, radical: string) => `${slot}:${radical}`;

/**
 * How much of a kanji's cell a radical takes, for the radical board: the rest of the kanji is drawn
 * from its own character squeezed into the other side, so it always comes out whole and clean.
 */
export const RADICAL_SHARE: Record<RadicalSlot, number> = { left: 0.42, right: 0.4, top: 0.4, bottom: 0.42 };
/** The atlas key of the rest of a kanji, drawn into the side its radical leaves free. */
export const partKey = (slot: RadicalSlot, part: string) => `part:${slot}:${part}`;
/** That free side, in pixels of a 64-pixel glyph cell. */
export function partBox(slot: RadicalSlot): { x: number; y: number; w: number; h: number } {
  const k = Math.round(RADICAL_SHARE[slot] * 64);
  return slot === 'left' ? { x: k, y: 3, w: 62 - k, h: 58 } : slot === 'right' ? { x: 2, y: 3, w: 62 - k, h: 58 }
    : slot === 'top' ? { x: 3, y: k, w: 58, h: 62 - k } : { x: 3, y: 2, w: 58, h: 62 - k };
}
