import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseCompetition, choosePace, saveNewGoal } from '../helpers.ts';

/** 폰의 터치 크기·시트 여백과 표 머리글이 붙는 자리. jsdom은 크기를 재지 못한다 */

/** 44px. 43.99999처럼 재질 때가 있어 소수점 오차만 봐준다 */
const TOUCH = 44 - 0.01;
const height = async (l: Locator) => (await l.boundingBox())!.height;

for (const width of [360, 412])
  test.describe(`터치 ${width}px`, () => {
    test.use({ viewport: { width, height: 780 }, isMobile: true, hasTouch: true });

    test('상단 검색·명령 팔레트·메뉴·접기·탭·선택기는 44px 이상, 시트 좌우 여백은 16px', async ({
      page,
    }) => {
      const sidePadding = (l: Locator) =>
        l.evaluate((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight]);

      await page.goto('./#/goal');
      await saveNewGoal(page, 'cm40', '시험');
      const search = page.locator('.uma-shell-search');
      const box = (await search.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(TOUCH);
      await search.tap();
      expect(await height(page.locator('.uma-palette__item').first())).toBeGreaterThanOrEqual(
        TOUCH,
      );
      await page.keyboard.press('Escape');

      await page.getByTestId('goal-chip').tap();
      expect(await height(page.locator('.uma-menu-item').first())).toBeGreaterThanOrEqual(TOUCH);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: '새 목표' }).first().tap();
      const dialog = page.getByRole('dialog', { name: '새 목표' });
      expect(await sidePadding(dialog.locator('.uma-dialog__body'))).toEqual(['16px', '16px']);
      await chooseCompetition(dialog, 'cm40');
      await choosePace(dialog);
      const fold = dialog.getByRole('button', { name: '이름과 가치 기준' });
      expect(await height(fold)).toBeGreaterThanOrEqual(TOUCH);
      await page.keyboard.press('Escape');

      await page.goto('./#/skill-budget');
      await page.locator('.uma-picker--popover input').first().tap();
      expect(await height(page.getByRole('option').first())).toBeGreaterThanOrEqual(TOUCH);

      await page.goto('./#/future');
      expect(await height(page.getByRole('tab').first())).toBeGreaterThanOrEqual(TOUCH);
      await page.getByTestId('future-open-state').getByRole('button').tap();
      const body = page.getByRole('dialog').locator('.uma-drawer__body');
      expect(await sidePadding(body)).toEqual(['16px', '16px']);
    });

    test('누르는 칩·묶음 선택·입력칸은 44px 이상, 글자가 두 배여도 낱말을 쪼개거나 돋보기와 겹치지 않는다', async ({
      page,
    }) => {
      const pressed = '.uma-segmented__item, button.uma-chip, .uma-input, .uma-select';
      for (const route of ['collection/cards', 'future/events', 'factors/new']) {
        await page.goto(`./#/${route}`);
        const items = page.getByRole('main').locator(pressed).filter({ visible: true });
        await expect(items).not.toHaveCount(0);
        const small = await items.evaluateAll(
          (els, min) =>
            els
              .filter((el) => el.getBoundingClientRect().height < min)
              .map((el) => `${el.className} ${el.textContent}`),
          TOUCH,
        );
        expect(small, route).toEqual([]);
      }

      await page.goto('./#/collection/cards');
      const first = page.locator('.uma-segmented__item').first();
      await expect(first).toBeVisible();
      await page.evaluate(() => {
        const root = document.documentElement;
        for (const k of ['xs', 'sm', 'md']) {
          const name = `--uma-text-${k}`;
          const now = parseFloat(getComputedStyle(root).getPropertyValue(name));
          root.style.setProperty(name, `${now * 2}px`);
        }
      });
      // 한 줄이면 글자 두 배(28px)여도 두 줄 높이가 되지 않는다
      expect(await height(first)).toBeLessThan(60);
      const search = page.locator('.uma-search').first();
      const icon = (await search.locator('.uma-icon').first().boundingBox())!;
      const textStart = await search.locator('input').evaluate((el) => {
        return el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
      });
      expect(icon.x + icon.width).toBeLessThanOrEqual(textStart);
    });
  });

test.describe('표 정렬 단추', () => {
  test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

  for (const [name, route] of [
    ['페이지에 붙는 표', 'future/events'],
    ['안에서 스크롤하는 표', 'skills/factors'],
  ] as const)
    test(`${name}: 터치로 머리글 칸 어디를 눌러도 정렬한다. 칸 높이는 그대로다`, async ({
      page,
    }) => {
      await page.goto(`./#/${route}`);
      const th = page.locator('.uma-table th:has(.uma-table__sort):visible').first();
      await th.scrollIntoViewIfNeeded();
      const { width, height: h } = (await th.boundingBox())!;
      expect(Math.round(h)).toBe(36);
      const sort = () => th.getAttribute('aria-sort');
      const first = await sort();
      await th.tap({ position: { x: width - 3, y: 2 } });
      await expect.poll(sort).not.toBe(first);
      const second = await sort();
      await th.tap({ position: { x: 3, y: h - 2 } });
      await expect.poll(sort).not.toBe(second);
    });
});

const top = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top);
const bottom = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().bottom);

async function openEvents(page: Page) {
  await page.goto('./#/future/events');
  const table = page.locator('.uma-table-wrap').first();
  await expect(table.locator('tbody tr').nth(30)).toBeAttached();
  return { table, th: table.locator('th').first(), bar: page.locator('.uma-shell-top') };
}

for (const width of [360, 1440])
  test.describe(`표 머리글 ${width}px`, () => {
    test.use({ viewport: { width, height: 780 } });

    test('페이지를 내려도 상단 바 바로 아래에 남고, 포커스한 행을 가리지 않는다', async ({
      page,
    }) => {
      const { table, th, bar } = await openEvents(page);
      await page.evaluate(() => window.scrollTo(0, 3000));
      expect(await top(table)).toBeLessThan(0);
      await expect.poll(() => top(th)).toBe(await bottom(bar));

      // 위쪽 행으로 거슬러 올라가면 머리글 아래에 보인다
      const row = table.locator('tbody tr').nth(3);
      await row.focus();
      expect(await top(row)).toBeGreaterThanOrEqual((await bottom(th)) - 1);
    });

    test('가로로 넘치면 표 안에서만 스크롤하고, 다시 들어맞으면 머리글이 붙는다', async ({
      page,
    }) => {
      const { table, th, bar } = await openEvents(page);
      const wide = await page.addStyleTag({ content: '.uma-table { min-width: 2000px }' });
      await expect(table).toHaveCSS('overflow-x', 'auto');
      expect(await table.evaluate((el) => ((el.scrollLeft = 200), el.scrollLeft))).toBe(200);
      const pageOverflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await pageOverflow()).toBeLessThanOrEqual(0);

      await wide.evaluate((el) => (el as Element).remove());
      await expect(table).toHaveCSS('overflow-x', 'visible');
      await page.evaluate(() => window.scrollTo(0, 3000));
      await expect.poll(() => top(th)).toBe(await bottom(bar));
    });

    test('안에서 스크롤하는 표(스킬 도감)는 페이지 끝까지 내려도 머리글이 보인다', async ({
      page,
    }) => {
      await page.goto('./#/skills');
      const table = page.locator('.uma-table-wrap').first();
      await expect(table.locator('tbody tr').nth(10)).toBeAttached();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      expect(await top(table.locator('th').first())).toBeGreaterThanOrEqual(
        await bottom(page.locator('.uma-shell-top')),
      );
    });
  });
