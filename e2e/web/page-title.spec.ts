import { expect, test } from '@playwright/test';
import { saveNewGoal } from '../helpers.ts';

/** 쪽 제목은 단추에 밀려 글자 가운데에서 쪼개지지 않는다(T24). 자리가 없으면 단추가 아랫줄로 내려간다 */
test.use({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });

const ROUTES =
  'goal collection planner deck skills factors skill-budget stamina future screens runners guides import settings';

test('폭 320에서 쪽 제목이 한 줄이고 쪽이 넘치지 않는다', async ({ page }) => {
  const broken: string[] = [];
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm40', '시험');
  for (const route of ROUTES.split(' ')) {
    await page.evaluate((r) => (location.hash = `#/${r}`), route);
    await page.waitForURL(new RegExp(`#/${route}`));
    const title = page.locator('.uma-page-header__title').first();
    if (
      !(await title.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      ))
    ) {
      broken.push(`${route}: 제목 없음`);
      continue;
    }
    await page.waitForTimeout(150);
    const lines = await title.evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.firstChild!);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
    });
    if (lines > 1) broken.push(`${route}: 제목 ${lines}줄`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) broken.push(`${route}: +${over}`);
  }
  expect(broken).toEqual([]);
});
