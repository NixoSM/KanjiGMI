import { test, expect, type Page } from '@playwright/test';

/** Characters that must never reach the page or the network: kanji and kana. */
const READABLE = /[぀-ヿ㐀-鿿]/;

async function answerCurrent(page: Page) {
  await page.waitForFunction(() => (window as any).__TEST_ANSWERS__);
  const a = await page.evaluate(() => (window as any).__TEST_ANSWERS__ as { tiles?: string[]; choice?: string });
  if (a.choice) await page.locator('#choices .choice').nth(Number(a.choice.slice(1))).click();
  else for (const t of a.tiles!) await page.locator('#tiles .tile').nth(Number(t.slice(1))).click();
  await page.evaluate(() => ((window as any).__TEST_ANSWERS__ = undefined));
  await page.locator('#go').click();
}

test('plays all 20 questions without leaking question text', async ({ page, context }) => {
  await context.clearCookies();
  await page.addInitScript(() => { try { localStorage.setItem('kanji-lang', 'ja'); } catch {} });
  const bodies: string[] = [];
  page.on('response', async (r) => { if (r.url().includes('/api/run/')) bodies.push(await r.text()); });
  const texts: string[] = [];

  await page.goto('/');
  await page.locator('#begin').click();
  for (let i = 0; i < 20; i++) {
    await expect(page.locator('#qno')).toBeVisible();
    texts.push(await page.locator('#board').innerText());
    await answerCurrent(page);
    await expect(page.locator('#go')).toBeEnabled();
    await page.locator('#go').click();
  }
  await expect(page.locator('#copy')).toBeVisible({ timeout: 15_000 });
  // Japanese UI shows no English chrome
  await expect(page.locator('#copy')).toHaveText('結果をコピー');
  await expect(page.locator('#bubble .en')).toBeEmpty();
  await expect(page.locator('#title')).toHaveText('放課後');
  await expect(page.locator('#results .score')).toContainText(/\d+/);

  // the board only ever holds chrome text: question numbers, instructions, the date
  const allowed = /第[一二三四五六七八九十]+問|読みを書け|傍線部の読みを書け|漢字を選べ|□に入る漢字は|[一二三四五六七八九十]文字|一字|正しい書き方を選べ|[一二三四五六七八九十]+月[一二三四五六七八九十]+日（.）|日直|あなた/g;
  for (const t of texts) expect(t.replace(allowed, '')).not.toMatch(READABLE);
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
