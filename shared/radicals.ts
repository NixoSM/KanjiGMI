import type { Slot } from './types';

/**
 * Radicals by where they usually sit, each with a host kanji. The board and the tiles show a
 * radical the way it looks inside a kanji (釒 not 金, ⺮ not 竹) by cutting it out of its host,
 * and the decoys for a radical question come only from radicals of the same position
 * (Nicola, 2026-12-04). Every host was checked by eye: a radical whose cut came out broken
 * (力 on the right, 斤, 斗, 冖, 土 at the bottom) is left out rather than shown wrong.
 */
export const RADICAL_HOSTS: Record<'left' | 'right' | 'top' | 'bottom', Record<string, string>> = {
  left: {
    亻: '休', 氵: '海', 扌: '持', 忄: '情', 彳: '往', 木: '村', 糸: '紙', 言: '話', 金: '鉄', 口: '味',
    日: '明', 月: '服', 目: '眼', 女: '始', 土: '地', 石: '砂', 禾: '秋', 衤: '補', 礻: '社', 犭: '猫',
    阝: '陸', 足: '路', 車: '転', 馬: '駅', 食: '飲', 貝: '財', 弓: '引', 歹: '残', 耳: '職', 米: '粉',
    虫: '蚊', 冫: '冷', 王: '理', 牛: '特', 子: '孫', 山: '峠', 巾: '帳', 酉: '配', 火: '灯', 方: '旅',
    舟: '船', 魚: '鮮', 骨: '髄', 片: '版', 矢: '短', 革: '鞍', 立: '端', 角: '解', 歯: '齢',
  },
  right: {
    刂: '別', 頁: '頭', 阝: '部', 攵: '放', 欠: '歌', 彡: '形', 隹: '雄', 殳: '段',
    寸: '射', 卩: '印', 見: '視', 鳥: '鳴', 戈: '戦',
  },
  top: {
    艹: '花', 宀: '安', 竹: '箱', 雨: '雪', 穴: '空', 亠: '交', 癶: '発', 罒: '置', 耂: '者',
    爫: '采', 人: '今', 山: '岸', 日: '最', 田: '男', 比: '皆', 士: '声', 夂: '冬', 立: '章', 西: '要', 羊: '美', 大: '奈', 白: '泉',
  },
  bottom: {
    心: '思', 灬: '点', 皿: '盆', 儿: '先', 貝: '賞', 女: '妻', 木: '架', 大: '奥', 口: '吾',
    衣: '装', 手: '掌', 力: '努', 糸: '累', 石: '碁',
  },
};

export type RadicalSlot = keyof typeof RADICAL_HOSTS;
export const isRadicalSlot = (s: Slot | undefined): s is RadicalSlot => !!s && s in RADICAL_HOSTS;
/** The host kanji a radical is cut from, for this position; undefined when it has none. */
export const radicalHost = (slot: Slot | undefined, radical: string): string | undefined =>
  isRadicalSlot(slot) ? RADICAL_HOSTS[slot][radical] : undefined;
