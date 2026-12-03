/**
 * Romaji → hiragana, following the Microsoft IME / Google IME romaji rules, so a
 * typed string counts exactly when an IME would turn it into the same kana.
 * `onnna` → おんな, `onna` → おんあ, `cati` → かち.
 */

const V = 'aiueo';
const T: Record<string, string> = {};
const add = (row: string, kana: string) => [...V].forEach((v, i) => { const k = [...kana][i]; if (k && k !== '・') T[row + v] = k; });
const yoon = (row: string, base: string) => { T[row + 'a'] = base + 'ゃ'; T[row + 'i'] = base + 'ぃ'; T[row + 'u'] = base + 'ゅ'; T[row + 'e'] = base + 'ぇ'; T[row + 'o'] = base + 'ょ'; };

add('', 'あいうえお');
add('k', 'かきくけこ'); add('g', 'がぎぐげご');
add('s', 'さしすせそ'); add('z', 'ざじずぜぞ');
add('t', 'たちつてと'); add('d', 'だぢづでど');
add('n', 'なにぬねの');
add('h', 'はひふへほ'); add('b', 'ばびぶべぼ'); add('p', 'ぱぴぷぺぽ');
add('m', 'まみむめも');
T.ya = 'や'; T.yu = 'ゆ'; T.yo = 'よ'; T.yi = 'い'; T.ye = 'いぇ';
add('r', 'らりるれろ');
T.wa = 'わ'; T.wi = 'うぃ'; T.wu = 'う'; T.we = 'うぇ'; T.wo = 'を';
T.ca = 'か'; T.ci = 'し'; T.cu = 'く'; T.ce = 'せ'; T.co = 'こ';
T.qa = 'くぁ'; T.qi = 'くぃ'; T.qu = 'く'; T.qe = 'くぇ'; T.qo = 'くぉ';
T.fa = 'ふぁ'; T.fi = 'ふぃ'; T.fu = 'ふ'; T.fe = 'ふぇ'; T.fo = 'ふぉ';
T.va = 'ゔぁ'; T.vi = 'ゔぃ'; T.vu = 'ゔ'; T.ve = 'ゔぇ'; T.vo = 'ゔぉ';
T.la = 'ぁ'; T.li = 'ぃ'; T.lu = 'ぅ'; T.le = 'ぇ'; T.lo = 'ぉ';
T.xa = 'ぁ'; T.xi = 'ぃ'; T.xu = 'ぅ'; T.xe = 'ぇ'; T.xo = 'ぉ';
T.lya = T.xya = 'ゃ'; T.lyu = T.xyu = 'ゅ'; T.lyo = T.xyo = 'ょ';
T.ltu = T.xtu = T.ltsu = T.xtsu = 'っ'; T.lwa = T.xwa = 'ゎ'; T.lka = T.xka = 'ゕ'; T.lke = T.xke = 'ゖ';
T.shi = 'し'; T.chi = 'ち'; T.tsu = 'つ'; T.ji = 'じ';
T.sha = 'しゃ'; T.shu = 'しゅ'; T.she = 'しぇ'; T.sho = 'しょ';
T.cha = 'ちゃ'; T.chu = 'ちゅ'; T.che = 'ちぇ'; T.cho = 'ちょ';
T.ja = 'じゃ'; T.ju = 'じゅ'; T.je = 'じぇ'; T.jo = 'じょ';
T.tsa = 'つぁ'; T.tsi = 'つぃ'; T.tse = 'つぇ'; T.tso = 'つぉ';
T.tha = 'てゃ'; T.thi = 'てぃ'; T.thu = 'てゅ'; T.the = 'てぇ'; T.tho = 'てょ';
T.dha = 'でゃ'; T.dhi = 'でぃ'; T.dhu = 'でゅ'; T.dhe = 'でぇ'; T.dho = 'でょ';
T.twa = 'とぁ'; T.twi = 'とぃ'; T.twu = 'とぅ'; T.twe = 'とぇ'; T.two = 'とぉ';
T.dwa = 'どぁ'; T.dwi = 'どぃ'; T.dwu = 'どぅ'; T.dwe = 'どぇ'; T.dwo = 'どぉ';
T.whu = 'う'; T.wha = 'うぁ'; T.whi = 'うぃ'; T.whe = 'うぇ'; T.who = 'うぉ';
for (const [r, b] of [['ky', 'き'], ['gy', 'ぎ'], ['sy', 'し'], ['zy', 'じ'], ['jy', 'じ'], ['ty', 'ち'], ['cy', 'ち'], ['dy', 'ぢ'], ['ny', 'に'],
  ['hy', 'ひ'], ['by', 'び'], ['py', 'ぴ'], ['my', 'み'], ['ry', 'り'], ['fy', 'ふ'], ['vy', 'ゔ'], ['qy', 'く']] as const) yoon(r, b);
T['-'] = 'ー';
T.nn = 'ん'; T["n'"] = 'ん';

const isConsonant = (c: string) => /[bcdfghjklmpqrstvwxyz]/.test(c);

function normalise(input: string): string {
  return [...input.toLowerCase()].map((c) => {
    const cp = c.codePointAt(0)!;
    return cp >= 0x30a1 && cp <= 0x30f6 ? String.fromCodePoint(cp - 0x60) : c;
  }).join('');
}

/**
 * Converts as far as possible. `rest` is the unconverted tail: with `final` false it holds
 * romaji that may still complete (shown dimmed); with `final` true a lone trailing `n`
 * commits to ん and anything left in `rest` means the input is not a valid kana string.
 */
export function toKana(input: string, final: boolean): { kana: string; rest: string } {
  const s = normalise(input);
  let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[ぁ-ゖー]/.test(c)) { out += c; i++; continue; }
    if (c === 'n') {
      const nx = s[i + 1];
      if (nx === undefined) { if (final) { out += 'ん'; i++; continue; } break; }
      if (nx === 'n' || nx === "'") { out += 'ん'; i += 2; continue; }
      if (isConsonant(nx) && nx !== 'y') { out += 'ん'; i++; continue; }
    } else if (isConsonant(c) && s[i + 1] === c) { out += 'っ'; i++; continue; }
    else if (c === 't' && s.startsWith('tch', i)) { out += 'っ'; i++; continue; }
    let hit = '';
    for (let len = 4; len >= 1; len--) { const k = s.slice(i, i + len); if (k.length === len && T[k] !== undefined) { hit = k; break; } }
    if (hit && !(hit === 'n' && !final)) { out += T[hit]; i += hit.length; continue; }
    break;
  }
  return { kana: out, rest: s.slice(i) };
}

/** True when an IME would turn `input` into exactly one of the accepted readings. */
export function matchesReading(input: string, answers: string[]): boolean {
  if (!input) return false;
  const { kana, rest } = toKana(input, true);
  return rest === '' && answers.includes(kana);
}

const SMALL: Record<string, string> = { ぁ: 'xa', ぃ: 'xi', ぅ: 'xu', ぇ: 'xe', ぉ: 'xo', ゃ: 'xya', ゅ: 'xyu', ょ: 'xyo', っ: 'xtu', ゎ: 'xwa', ゕ: 'xka', ゖ: 'xke', ん: 'nn', ー: '-', を: 'wo', ゔ: 'vu' };
let REVERSE: Map<string, string> | undefined;
/** A romaji spelling that converts back to exactly `kana` (one key per kana; used by tests and E2E only). */
export function toRomaji(kana: string): string {
  if (!REVERSE) {
    REVERSE = new Map();
    for (const [k, v] of Object.entries(T)) if ([...v].length === 1 && !REVERSE.has(v) && /^[a-z]+$/.test(k) && k !== 'nn') REVERSE.set(v, k);
    for (const [k, v] of Object.entries(SMALL)) REVERSE.set(k, v);
  }
  return [...kana].map((c) => REVERSE!.get(c) ?? c).join('');
}
