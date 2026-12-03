import { formOf } from '../../shared/rules';
import type { Form } from '../../shared/types';

export interface Line { ja: string; en: string }

/*
 * Sensei's voice. The Japanese and the English are written separately: each is meant to be
 * natural and funny on its own, so the English is never a translation of the Japanese.
 * Registers: kind = gentle ね/わよ; smug = condescending; angry = clipped, sputtering;
 * scary = quiet and wrong; ascended = serene, overblown, slightly ridiculous; void = nothing.
 */

/** What Sensei says after a correct answer that brings her to step i (step 0 opens the quiz). */
export const LINES: Line[][] = [
  [ // 0 · kind: opening
    { ja: 'じゃあ、始めましょうか。肩の力を抜いてね。', en: "Right, let's begin. Pencils ready, panic optional." },
    { ja: 'はい、席について。一問目からいくわよ。', en: "Eyes front, everyone. This won't hurt. Much." },
    { ja: 'さて、今日もやりましょうか。', en: "Okay! Let's see what's rattling around in there today." },
  ],
  [ // 1
    { ja: 'うん、正解。いい調子ね。', en: 'Correct! Gold star. A metaphorical one. Budget cuts.' },
    { ja: 'はい、よくできました。', en: "Lovely. I'm marking that with my good pen." },
    { ja: 'あら、すらすら書けたじゃない。', en: 'Ooh, no hesitation at all. I like that.' },
  ],
  [ // 2
    { ja: 'えらいえらい。ちゃんと予習してきたのね。', en: 'Look at you, doing the homework like some kind of hero.' },
    { ja: 'その調子、その調子。', en: "Keep that up and I'll have to stop going easy on you." },
    { ja: 'ふふ、先生ちょっと感動しちゃった。', en: "I'm tearing up a little. It's the chalk dust. Probably." },
  ],
  [ // 3
    { ja: 'すごいじゃない。もしかして得意なの？', en: 'Wait. Are you secretly good at this?' },
    { ja: 'ここまで順調ね。……ふーん。', en: 'Smooth sailing so far. Hm. Hmm. Hmmm.' },
    { ja: 'あれ、意外とやるのね。', en: "Huh. You're better than your handwriting suggested." },
  ],
  [ // 4 · smug
    { ja: 'ま、これくらいは常識よね。', en: 'Well, obviously. A toddler could do that one.' },
    { ja: 'そのくらいで得意にならないでね。', en: "Don't let it go to your head. There's not a lot of room up there." },
    { ja: 'はいはい、正解正解。', en: 'Yes, yes, correct. Would you like a sticker?' },
  ],
  [ // 5
    { ja: 'まぐれでしょ？ 顔に書いてあるわよ。', en: "Lucky guess. It's written all over your face. In hiragana." },
    { ja: 'その程度で喜んでるの？ かわいいわね。', en: "Aww. You're proud of that one. Adorable." },
    { ja: '簡単すぎたかしら。先生、反省しなくちゃ。', en: "I made that one too easy. My mistake. It won't happen again." },
  ],
  [ // 6
    { ja: '次はそうはいかないわよ。', en: 'Enjoy it. The next one bites.' },
    { ja: 'ふふん。本番はここからよ。', en: 'Cute warm-up. Now the real test begins.' },
    { ja: 'へえ。じゃあ、これはどうかしら。', en: "Oh? Then let's see you handle THIS one." },
  ],
  [ // 7
    { ja: 'ちょ、ちょっと待って。今のも合ってるの？', en: 'Hold on. Hold ON. That was right too?' },
    { ja: 'え、あれ？ 答え、見てないわよね？', en: "You're not peeking, are you? Turn out your pockets." },
    { ja: 'ふ、ふーん。まあ、たまにはね。', en: 'F-fine. Even a broken clock is right twice a day.' },
  ],
  [ // 8 · angry
    { ja: 'なっ……正解ですって！？', en: "Excuse me?! That's... no. That's CORRECT?!" },
    { ja: 'うそ。うそでしょ。', en: 'No. Nope. I do not accept this.' },
    { ja: 'ちょっと！ 誰に習ったのよ、それ！', en: 'Who taught you that?! I want NAMES!' },
  ],
  [ // 9
    { ja: 'チョーク折れたじゃない！ どうしてくれるの！', en: 'You made me snap my chalk! That was my GOOD chalk!' },
    { ja: '黒板消し、投げるわよ！？', en: 'One more and the eraser goes airborne.' },
    { ja: 'くっ……今のは、たまたまよ！', en: 'That was a FLUKE and we both know it!' },
  ],
  [ // 10
    { ja: 'もう手加減しないんだから！', en: "That's it. No more Miss Nice Teacher." },
    { ja: '本気出すわよ。いいのね！？', en: 'You want hard mode? You GOT hard mode.' },
    { ja: 'なんで分かるのよ……！', en: 'HOW. How do you KNOW these?!' },
  ],
  [ // 11
    { ja: 'もう許さない！ 居残り決定よ！', en: "Detention! For being correct! It's allowed, I checked!" },
    { ja: '職員室で問題、作り直してくる！', en: "I'm rewriting the syllabus. Tonight. Out of spite." },
    { ja: 'はあ、はあ……まだまだよ。', en: "Hah... hah... I'm not winded. YOU'RE winded." },
  ],
  [ // 12 · scary
    { ja: '……そう。', en: '...Oh. I see.' },
    { ja: '……ふふ。正解。', en: "...Correct. Isn't that nice." },
    { ja: '……よく、できました。', en: '...Very. Good.' },
  ],
  [ // 13
    { ja: '放課後は、まだ長いわよ。', en: "Nobody's coming to pick you up. Take all the time you need." },
    { ja: '外、暗くなってきたわね。', en: "It's gotten dark outside. Funny. It's only four o'clock." },
    { ja: '時計の針、さっきから動いてないの。気づいてた？', en: "The clock stopped a while ago. Did you notice? Don't look." },
  ],
  [ // 14
    { ja: 'あなた……何者なの。', en: 'What are you.' },
    { ja: '前にも、その席に座っていたわよね？', en: "You've sat in that seat before. Many times. Haven't you." },
    { ja: '名簿に、あなたの名前がないの。', en: "Your name isn't on my register. It never was." },
  ],
  [ // 15
    { ja: 'レンズに、ひびが入ったわ。', en: "There's a crack in my lens. There wasn't one before you." },
    { ja: 'チャイムが鳴らないの。もう、ずっと。', en: "The bell isn't going to ring. Not today. Not ever." },
    { ja: '……あと少しで、見えそう。', en: '...Almost. I can almost see it.' },
  ],
  [ // 16 · ascended
    { ja: 'ああ……ついに現れたのね、真の弟子が。', en: 'Behold. The prophecy foretold a student who actually did the reading.' },
    { ja: '聞こえる……漢字たちが、あなたを祝福しているわ。', en: 'Hark. The kanji are singing. In five readings at once.' },
    { ja: 'この教室に、光が差しているわ。', en: 'The fluorescent lights have never been this holy.' },
  ],
  [ // 17
    { ja: '部首が……部首が見える……！', en: "I can see the radicals. All 214 of them. They're beautiful." },
    { ja: 'わたしは今、辞書と一つになった。', en: 'I am one with the dictionary. I am the index.' },
    { ja: '画数の向こう側へ、ようこそ。', en: 'Welcome, child, to the far side of stroke order.' },
  ],
  [ // 18
    { ja: 'もう教えることは、何もないわ。', en: "I have nothing left to teach you. I'm just going to float here." },
    { ja: 'あなたの答案、額に入れて飾りたい。', en: "I'm framing your answer sheet. In gold. On the moon." },
    { ja: 'さあ、最後の扉を開きなさい。', en: 'Go forth. The last door is open. Mind the void.' },
  ],
  [ // 19 · void
    { ja: '＿＿＿＿＿＿', en: '______' },
    { ja: '＿＿＿＿＿＿＿', en: '_______' },
    { ja: '＿＿＿＿', en: '____' },
  ],
];

/** What she says when you miss, per form: the gloat before she steps back. */
export const MISS: Record<Form, Line[]> = {
  kind: [
    { ja: 'あらあら、惜しかったわね。', en: 'Ooh, so close! Well... not THAT close.' },
    { ja: 'ドンマイ。次があるわよ。', en: "Oops! That's okay. Mistakes are how we learn. Learn faster." },
    { ja: 'うーん、残念。でも悪くないわ。', en: 'Not quite. But I admire the confidence.' },
  ],
  smug: [
    { ja: 'ほらね？ やっぱり。', en: "And there it is. I knew you'd miss that one." },
    { ja: 'はい、残念でした〜。', en: 'Bzzt! Wrong! Do try to keep up.' },
    { ja: 'ふふん、そう来ると思った。', en: 'Exactly the mistake I planned for. Thank you for your cooperation.' },
  ],
  angry: [
    { ja: 'ほら見なさい！ 調子に乗るからよ！', en: "HA! That's what you get for being smug at me!" },
    { ja: 'ざまあみなさい！', en: 'YES! Wrong! Best moment of my week!' },
    { ja: 'ふん！ まだまだ甘いわね！', en: 'Hmph! Not so clever NOW, are we?' },
  ],
  scary: [
    { ja: 'ふふ……ふふふ……', en: 'heh... hehehe... there you are.' },
    { ja: '……間違えたわね。', en: "...Wrong. I'll remember that. I remember everything." },
    { ja: 'ねえ……もっと、間違えて？', en: '...Do it again. I liked that.' },
  ],
  ascended: [
    { ja: '迷える子羊よ……', en: 'Oh, little lamb. You have strayed from the radical.' },
    { ja: '赦します。……でも、減点です。', en: 'You are forgiven. You are also marked wrong.' },
    { ja: 'その誤りもまた、修行なのです。', en: 'Even this error is part of your journey. The wrong part.' },
  ],
  void: [
    { ja: '＿＿＿＿＿＿＿', en: '_______' },
    { ja: '＿＿＿＿＿', en: '_____' },
    { ja: '＿＿＿＿＿＿＿＿＿', en: '_________' },
  ],
};

export const INTRO: Line = { ja: '放課後の小テストよ。二十問、逃げずに解きなさい。', en: "After-school quiz. Twenty questions. Nobody leaves until I say so." };

export const CLOSING: Record<Form, Line[]> = {
  kind: [
    { ja: 'また明日ね。気をつけて帰るのよ。', en: 'See you tomorrow! Straight home, no detours.' },
    { ja: 'お疲れさま。今日はゆっくり休んでね。', en: 'Good work today. Go eat something with a vegetable in it.' },
    { ja: 'よくがんばりました。また明日。', en: "Well done. Same time tomorrow? I'll bring harder ones." },
  ],
  smug: [
    { ja: 'ま、こんなものでしょう。', en: 'About what I expected. From you.' },
    { ja: '明日は、もう少しだけ期待してあげる。', en: "Tomorrow I'll expect slightly more. Slightly." },
    { ja: 'ふふん、今日も先生の勝ちね。', en: 'Sensei wins again. As is tradition.' },
  ],
  angry: [
    { ja: '明日は覚えてなさいよ！', en: "This isn't over! I'm going home to study! I mean, to PREPARE!" },
    { ja: '明日はぜったい、もっと難しくしてやるんだから！', en: "Tomorrow's quiz will be HARDER. I'm writing it angry." },
    { ja: '……次は負けないんだから！', en: "Rematch. Tomorrow. Come ready. I'm bringing a dictionary." },
  ],
  scary: [
    { ja: '明日も……来るわよね？', en: "You'll come back tomorrow. Won't you. You will." },
    { ja: 'ほら、ドアが開いたわ。今日のところはね。', en: "The door's unlocked now. For today." },
    { ja: '帰り道、振り返っちゃだめよ。', en: "Don't look back on your way home. Just... don't." },
  ],
  ascended: [
    { ja: 'あなたこそが、先生だったのね。', en: "All along, YOU were the teacher. Also, I'm a cloud now." },
    { ja: 'わたしは天に還ります。採点は、また明日。', en: 'I return to the heavens. Your grades will be posted in the stars.' },
    { ja: '漢字の神さまが、あなたを見ていたわ。', en: 'The god of kanji was watching. They gave you a thumbs up.' },
  ],
  void: [
    { ja: '＿＿＿＿＿＿＿＿', en: '________' },
    { ja: '＿＿＿＿＿＿', en: '______' },
    { ja: '＿＿＿＿＿＿＿＿＿＿', en: '__________' },
  ],
};

/** A steady number for a day, so everyone hears the same variant on the same day. */
export function daySeed(day: string): number {
  let h = 2166136261;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function line(step: number, correct: boolean, seed = 0): Line {
  const v = seed % 3;
  return correct ? LINES[step][v] : MISS[formOf(step)][v];
}

export const closing = (form: Form, seed = 0): Line => CLOSING[form][seed % 3];
export const miss = (form: Form, seed = 0): Line => MISS[form][seed % 3];
