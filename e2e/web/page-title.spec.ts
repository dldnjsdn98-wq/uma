import { expect, test } from '@playwright/test';
import { saveNewGoal } from '../helpers.ts';

/** 쪽 제목은 단추에 밀려 글자 가운데에서 쪼개지지 않는다(T24). 자리가 없으면 단추가 아랫줄로 내려간다 */
test.use({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });

const ROUTES =
  'goal collection planner deck skills factors skill-budget stamina future screens runners guides import settings';

test('폭 320에서 쪽 제목이 글자 가운데에서 쪼개지지 않고 쪽이 넘치지 않는다', async ({ page }) => {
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
    // 이름 제목은 한 줄이다. 문장 제목(PageHeader kind="sentence")은 줄이 나뉘어도 되지만 낱말은 쪼개지지 않는다
    const split = await title.evaluate((el) => {
      const text = el.firstChild as Text;
      const sentence = !!el.closest('.uma-page-header--sentence');
      return [...text.data.matchAll(sentence ? /\S+/g : /^[^]+$/g)].flatMap(
        ({ 0: part, index }) => {
          const r = document.createRange();
          r.setStart(text, index);
          r.setEnd(text, index + part.length);
          const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
          return lines === 1 ? [] : [`'${part}' ${lines}줄`];
        },
      );
    });
    broken.push(...split.map((x) => `${route}: 제목 ${x}`));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) broken.push(`${route}: +${over}`);
  }
  expect(broken).toEqual([]);
});
