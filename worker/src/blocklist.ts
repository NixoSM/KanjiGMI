/** A deliberately small list; matching ignores case, spaces and punctuation. */
const WORDS = [
  'nigger', 'nigga', 'faggot', 'retard', 'kike', 'spic', 'chink', 'tranny', 'hitler', 'nazi', 'rape', 'cunt',
  'ちんこ', 'ちんぽ', 'まんこ', 'せっくす', 'しね', '死ね', 'ころす', '殺す', 'きちがい', '気違い', 'かたわ', 'めくら', 'つんぼ', 'ガイジ', 'がいじ', 'ちょん', 'チョン', '支那', 'しな人',
];
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}_]/gu, '');
export function blocked(nick: string): boolean {
  const n = norm(nick);
  return WORDS.some((w) => n.includes(norm(w)));
}
