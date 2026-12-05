import { test, expect, type Page } from '@playwright/test';
import { toKana } from '../../shared/romaji';

/** Characters that must never reach the page or the network: kanji and kana. */
const READABLE = /[぀-ヿ㐀-鿿]/;

type Answer = { tiles?: string[]; choice?: string; typed?: string; pairs?: [string, string][] };

/** Waits for the current question and takes its right answer from the E2E hook. */
async function takeAnswer(page: Page): Promise<Answer> {
  await page.waitForFunction(() => (window as any).__TEST_ANSWERS__);
  const a = await page.evaluate(() => (window as any).__TEST_ANSWERS__ as Answer);
  await page.evaluate(() => ((window as any).__TEST_ANSWERS__ = undefined));
  return a;
}

/** Puts the answer in, the way a player would, without handing it in. */
async function fillIn(page: Page, a: Answer, touch: boolean) {
  if (a.choice) await page.locator('#choices .choice').nth(Number(a.choice.slice(1))).click();
  else if (a.typed !== undefined) {
    // the phone's own keyboard (or a desk keyboard) types into the answer box
    if (touch) await page.locator('#answerbox').tap();
    await expect(page.locator('#answerbox')).toBeFocused();
    await page.keyboard.type(touch ? toKana(a.typed, true).kana : a.typed);
  } else if (a.pairs) {
    // tap each word, then its reading, on the board (dots sit between the columns)
    for (const [l, r] of a.pairs) for (const id of [l, r]) await tapMatch(page, id);
  } else for (const t of a.tiles!) await page.locator('#tiles .tile').nth(Number(t.slice(1))).click();
}

const handIn = async (page: Page, a: Answer) => (a.typed !== undefined ? page.keyboard.press('Enter') : page.locator('#go').click());

async function answerCurrent(page: Page, touch: boolean) {
  const a = await takeAnswer(page);
  await fillIn(page, a, touch);
  await handIn(page, a);
}

/** Clicks a matching item by id using the same geometry the board paints with. */
async function tapMatch(page: Page, id: string) {
  const pt = await page.evaluate((id) => (window as any).__matchPoint?.(id), id);
  expect(pt, `no point for ${id}`).toBeTruthy();
  await page.mouse.click(pt.x, pt.y);
}

test('plays all 20 questions without leaking question text', async ({ page, context, isMobile }) => {
  await context.clearCookies();
  await page.addInitScript(() => { try { localStorage.setItem('kanji-lang', 'ja'); } catch {} });
  const bodies: string[] = [];
  page.on('response', async (r) => { if (r.url().includes('/api/run/')) bodies.push(await r.text()); });
  const texts: string[] = [];

  await page.goto('/');
  await page.locator('#begin').click();
  let resumed = false;
  for (let i = 0; i < 20; i++) {
    await expect(page.locator('#qno')).toBeVisible();
    // the board's own text, without the chrome (question number, prompt, hint, date)
    texts.push(await page.evaluate(() => {
      const b = document.querySelector('#board')!.cloneNode(true) as HTMLElement;
      b.querySelectorAll('#qhead, #hint, #date, #duty, [hidden]').forEach((e) => e.remove());
      return b.innerText;
    }));
    // the first typed question from Q10 (Q10 itself may be a pick, such as 四字熟語)
    await page.waitForFunction(() => (window as any).__TEST_ANSWERS__);
    if (i >= 9 && !resumed && await page.locator('#sheet').isVisible()) {
      resumed = true;
      if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // a reload mid-question resumes the same question with an empty sheet
      const qno = await page.locator('#qno').innerText();
      await page.locator('#answerbox').click();
      await page.keyboard.type('a');
      await page.reload();
      await page.locator('#begin').click();
      await expect(page.locator('#qno')).toHaveText(qno);
      await expect(page.locator('#sheet')).toBeVisible();
      await expect(page.locator('#go')).toBeDisabled();
    }
    await answerCurrent(page, isMobile);
    await expect(page.locator('#go')).toBeEnabled();
    await page.locator('#go').click();
  }
  expect(resumed, 'no typed question from Q10 on').toBe(true);
  await expect(page.locator('#copy')).toBeVisible({ timeout: 15_000 });
  // Japanese UI shows no English chrome
  await expect(page.locator('#copy')).toHaveText('結果をコピー');
  await expect(page.locator('#bubble .en')).toBeEmpty();
  await expect(page.locator('#title')).toHaveText('放課後');
  await expect(page.locator('#results .score')).toContainText(/\d+/);

  // the board holds no question text: everything readable on it is chrome
  for (const t of texts) expect(t).not.toMatch(READABLE);
  for (const b of bodies) expect(b).not.toMatch(READABLE);

  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  // one switch flips the whole UI to English, with no Japanese left in the chrome
  await page.locator('.langbtn:visible').click();
  await expect(page.locator('#copy')).toHaveText('Copy result');
  await expect(page.locator('#title')).toHaveText('After school');
  await expect(page.locator('#bubble .ja')).toBeEmpty();
  expect(await page.locator('#nbextra').innerText()).not.toMatch(READABLE);
  await page.locator('#copy').click();
  await expect(page.locator('#note')).toHaveText(/Copied|After-school/);
  const note = await page.locator('#note').innerText();
  const shared = note.includes('Copied') ? await page.evaluate(() => navigator.clipboard.readText()).catch(() => '') : note;
  if (shared) expect(shared).toMatch(/^After-school Kanji Test \d\d\/\d\d\n(?:[🟩🟥]{5} ){3}[🟩🟥]{5}\nSensei: .+ \| \d+ pts \| (?:top \d+%|#\d+ of \d+)/u);

  // signing: type a name and press Enter; the name shows up on today's board
  // (desktop and mobile share one IP, so only one of them is the counted first run)
  if (await page.locator('#signform').isVisible()) {
    await page.locator('#nick').fill('tester');
    await page.locator('#nick').press('Enter');
    await expect(page.locator('#results ol')).toContainText('tester');
    await expect(page.locator('#sign')).toBeDisabled();
  } else {
    await expect(page.locator('#results')).not.toContainText('Type a name below');
  }
});

test('hard mode types from Q1, shows what an answer is worth, and lets you give up', async ({ page, context }) => {
  await context.clearCookies();
  await page.addInitScript(() => { try { localStorage.setItem('kanji-lang', 'en'); } catch {} });
  await page.goto('/');
  await expect(page.locator('#nbextra .club a')).toHaveAttribute('href', 'https://discord.gg/vXNvyxU44k');
  // both doors are on the title, with the hard one explained and a live count of who chose it
  await expect(page.locator('#beginhard')).toHaveAccessibleName('Start on 難');
  await expect(page.locator('#hardhelp')).toHaveText('Every reading typed, no hints, ×1.15 points');
  await expect(page.locator('#hardcount')).toHaveText('Nobody has dared 難 yet today');
  await page.locator('#beginhard').click();
  await expect(page.locator('body')).toHaveClass(/hard/);
  await expect(page.locator('.worth:visible').first()).toHaveText(/^\+\d+$/);
  // in hard mode the first answer is typed, even though Q1 is normally tiles
  if (await page.locator('#sheetwrap').isVisible()) await expect(page.locator('#hint')).toHaveText('typed in romaji or kana');
  await page.locator('#giveup').click();
  await expect(page.locator('#giveup')).toHaveText('Sure?');
  await page.locator('#giveup').click();
  await expect(page.locator('#bubble .en')).toContainText('Giving up already?');
  await expect(page.locator('#go')).toHaveText('next');
});

test('a right answer shows and sounds its points even with reduced motion; the worth plate keeps its width', async ({ browser, isMobile }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile, hasTouch: isMobile });
  const page = await context.newPage();
  await page.addInitScript(() => {
    try { localStorage.setItem('kanji-lang', 'en'); } catch {}
    (window as any).__sounds = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a: any[]) { (window as any).__sounds++; return start.apply(this, a as any); };
  });
  await page.goto('/');
  await page.locator('#begin').click();
  // the plate is as wide for +9 as for +138
  const plate = page.locator(isMobile ? '#topbar .worth' : '#worthplate');
  await expect(page.locator('.worth:visible').first()).toHaveText(/^\+\d+$/);
  const widthFor = async (t: string) => { await page.evaluate((t) => document.querySelectorAll('.worth').forEach((e) => (e.textContent = t)), t); return (await plate.boundingBox())!.width; };
  expect(await widthFor('+9')).toBeCloseTo(await widthFor('+138'), 0);
  const a = await takeAnswer(page);
  await fillIn(page, a, isMobile);
  const before = await page.evaluate(() => (window as any).__sounds);
  await handIn(page, a);
  await expect(page.locator('.gain')).toHaveText(/^\+\d+$/);
  // the right-answer chime and the points sound
  await expect.poll(() => page.evaluate(() => (window as any).__sounds - 0)).toBeGreaterThanOrEqual(before + 2);
  await context.close();
});

test('a full leaderboard and your rank stay on the blackboard', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the phone board grows to fit');
  const day = '2026-12-04';
  await page.route('**/api/run/start', (r) => r.fulfill({ json: { runId: 'r', day, index: 20, step: 10, score: 853, history: Array(20).fill(1), hard: false, done: true } }));
  await page.route('**/api/day/stats*', (r) => r.fulfill({ json: { day, n: 21, histogram: Array(30).fill(1), mine: { score: 853, counted: true, rank: 12, of: 21 } } }));
  const names = ['tism', 'まちやす', 'finster', 'jeff', 'aimi', '生姜', 'vinicius', 'Taki', 'Frisk', ':0iq:'];
  await page.route('**/api/leaderboard*', (r) => r.fulfill({ json: { top: names.map((nick, i) => ({ nick, score: 1400 - i * 60, hard: i === 1 })), me: { rank: 12, score: 853 } } }));
  await page.goto('/');
  await page.locator('#begin').click();
  await expect(page.locator('#results li')).toHaveCount(10);
  // both columns end above the chalk ledge (the results box is the board's writing area)
  const results = (await page.locator('#results').boundingBox())!;
  for (const col of ['#results > div:first-child > :last-child', '#results .lb > :last-child']) {
    const box = (await page.locator(col).boundingBox())!;
    expect(box.y + box.height, col).toBeLessThanOrEqual(results.y + results.height + 1);
  }
});
