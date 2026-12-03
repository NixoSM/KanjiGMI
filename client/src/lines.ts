import { formOf } from '../../shared/rules';
import type { Form } from '../../shared/types';

export interface Line { ja: string; en: string }

/** What Sensei says after a correct answer that brings her to step i. */
export const LINES: Line[] = [
  { ja: 'さあ、はじめましょうか。', en: "Well then, shall we begin?" },
  { ja: 'はい、よくできました♪', en: 'Well done, dear ♪' },
  { ja: 'あら、えらいわね。', en: 'My, aren’t you clever.' },
  { ja: 'ふふ、先生うれしいな。', en: 'Hehe. Sensei is pleased.' },
  { ja: 'ふーん。これくらい当然よね？', en: 'Hmph. Surely you knew THAT one?' },
  { ja: 'まぐれでしょう、どうせ。', en: 'A fluke, no doubt.' },
  { ja: '…次は、そうはいかないわよ。', en: '…The next one won’t be so kind.' },
  { ja: 'ちょ、ちょっと待ちなさい。', en: 'W-wait just a moment.' },
  { ja: 'なっ…正解ですって！？', en: 'W-what?! That’s… correct?!' },
  { ja: '誰に教わったの、それ！', en: 'Who taught you that?!' },
  { ja: 'チョークが…折れたじゃない！', en: 'You made me snap the chalk!' },
  { ja: 'もう許さないんだから！！', en: 'That’s it. No more mercy!!' },
  { ja: '……そう。', en: '……I see.' },
  { ja: '放課後は、まだ長いわよ。', en: 'After school is long, you know.' },
  { ja: 'あなた、何者なの。', en: 'What ARE you.' },
  { ja: 'レンズに、ひびが。', en: 'My lens… it cracked.' },
  { ja: 'ああ…ついに真の弟子が…', en: 'At last… a true disciple.' },
  { ja: '光が…見えるわ。', en: 'I see… the light.' },
  { ja: 'もう教えることは、何もない。', en: 'There is nothing left to teach you.' },
  { ja: '＿＿＿＿＿＿', en: '______' },
];

/** What she says when you miss, per form: the gloat before she steps back. */
export const MISS: Record<Form, Line> = {
  kind: { ja: 'あらあら、惜しかったわね。', en: 'Oh dear, so close.' },
  smug: { ja: 'ほらね？ やっぱり。', en: 'See? I knew it.' },
  angry: { ja: 'ハッ！ 甘いのよ！', en: 'Ha! Too sweet by half!' },
  scary: { ja: 'ふふ…ふふふ…', en: 'heh… hehehe…' },
  ascended: { ja: '迷える子羊よ…', en: 'Oh, lost little lamb…' },
  void: { ja: '＿＿＿＿＿＿＿', en: '_______' },
};

export const INTRO: Line = { ja: '放課後の小テストよ。二十問、逃げずに解きなさい。', en: 'An after-school quiz. Twenty questions. No running away.' };
export const CLOSING: Record<Form, Line> = {
  kind: { ja: 'また明日ね。気をつけて帰るのよ。', en: 'See you tomorrow. Get home safe.' },
  smug: { ja: 'ま、こんなものでしょう。', en: 'About what I expected.' },
  angry: { ja: '明日は覚えてなさいよ！', en: 'Just you wait until tomorrow!' },
  scary: { ja: '明日も…来るのよね？', en: 'You will… come back tomorrow, yes?' },
  ascended: { ja: 'あなたこそ、先生だったのね。', en: 'It was you who was the teacher.' },
  void: { ja: '＿＿＿＿＿＿＿＿', en: '________' },
};

export function line(step: number, correct: boolean): Line {
  return correct ? LINES[step] : MISS[formOf(step)];
}
