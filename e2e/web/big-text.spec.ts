import { expect, test, type Page } from '@playwright/test';
import { saveIndividual, saveNewGoal } from '../helpers.ts';

/**
 * 기기의 글자를 200%로 키운 폭 360의 폰(T30 3단계): 숫자와 이름이 겹치거나 화면 밖으로 나가지 않는다.
 * 큰 글자는 text-size-adjust로 흉내 낸 것이고 실제 기기가 아니다
 */
test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

const enlarge = (page: Page) =>
  page.addStyleTag({ content: 'html { -webkit-text-size-adjust: 200% !important }' });

/** 서로 겹친 글자 상자의 짝 */
const overlaps = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => {
    const boxes = els.flatMap((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].map((r) => ({ el, r }));
    });
    return boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b) => {
        if (a.el === b.el) return [];
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        return x > 1 && y > 4 ? [`${a.el.textContent} × ${b.el.textContent}`] : [];
      }),
    );
  });

test('공략 서랍의 목표 스탯 숫자가 서로 겹치지 않는다', async ({ page }) => {
  await page.goto('./#/guides');
  await page.getByRole('list', { name: '주자 공통 공략' }).getByRole('button').first().click();
  await expect(page.getByRole('dialog').locator('.uma-stat__value').first()).toBeVisible();
  await enlarge(page);
  expect(await overlaps(page, '[role=dialog] .uma-stat__value')).toEqual([]);
});

test('온존 계산 막대의 기준선 이름이 겹치지 않고 막대 안에 있다', async ({ page }) => {
  await page.goto('./#/stamina');
  const label = page.locator('.uma-progress__marker-label');
  await expect(label).toHaveCount(2);
  for (const big of [false, true]) {
    if (big) await enlarge(page);
    expect(await overlaps(page, '.uma-progress__marker-label')).toEqual([]);
    const rail = (await page.locator('.uma-progress--marked').first().boundingBox())!;
    for (const l of await label.all()) {
      const box = (await l.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(rail.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(rail.x + rail.width + 1);
    }
  }
});

test('버튼이 다음 줄로 내려가도 메뉴는 화면 안에 뜬다', async ({ page }) => {
  await page.goto('./#/factors/new');
  await saveIndividual(page, '시험', ['스피드']);
  await page.goto('./#/factors');
  const more = page.getByRole('main').getByRole('button', { name: '더보기' });
  await expect(more).toBeVisible();
  await enlarge(page);
  await more.click();
  const menu = (await page.locator('.uma-popover').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(360);
});

test('긴 주자 이름의 칩이 화면 밖으로 나가지 않는다', async ({ page }) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm40');
  await page.goto('./#/runners');
  await page.getByRole('button', { name: '주자 추가' }).first().click();
  const editor = page.getByTestId('runner-editor');
  const name = '엘 콘도르 파사 [쿠쿨칸 몽크] 본육성 두 번째';
  await editor.getByLabel('이름', { exact: true }).fill(name);
  await page.keyboard.press('Escape');
  const chip = page.getByRole('main').getByRole('button', { name });
  await expect(chip).toBeVisible();
  await enlarge(page);
  const box = (await chip.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(360 - 15);
});

test('덱의 펼친 추가 후보와 하단 탭이 화면 밖으로 나가거나 잘리지 않는다', async ({ page }) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm40');
  await page.goto('./#/deck/factor');
  await page
    .getByRole('main')
    .getByRole('button', { name: /^추가 후보/ })
    .click();
  await expect(
    page.getByRole('list', { name: '추가 후보' }).getByRole('button').first(),
  ).toBeVisible();
  const size = () =>
    page.evaluate(() => {
      const bar = document.querySelector('.uma-shell-tabs')!;
      const main = document.querySelector('main')!;
      return {
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cut: bar.scrollHeight - bar.clientHeight,
        bar: bar.getBoundingClientRect().height,
        // 막대에 가리지 않게 본문 아래에 둔 여백
        room: parseFloat(getComputedStyle(main).paddingBottom),
      };
    });
  expect(await size()).toMatchObject({ over: 0, cut: 0, bar: 60 });
  await enlarge(page);
  const big = await size();
  expect(big).toMatchObject({ over: 0, cut: 0 });
  expect(big.bar).toBeGreaterThan(60);
  expect(big.room).toBeGreaterThan(big.bar);
});
