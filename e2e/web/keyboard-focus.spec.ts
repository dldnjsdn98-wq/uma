import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseCompetition, choosePace } from '../helpers.ts';

/**
 * 떠 있는 층을 배경을 눌러 닫은 뒤의 포커스(D160), 표를 키보드로 스크롤하기(D161), 층이 열릴 때의 본문 자리.
 * jsdom은 셋 다 흉내 내지 못한다
 */

test.describe('배경을 눌러 닫으면 연 단추로 포커스가 돌아온다(D160)', () => {
  test('대화상자. 안에서 누르고 바깥에서 떼면 닫히지 않는다', async ({ page }) => {
    await page.goto('./#/goal');
    const trigger = page.getByRole('button', { name: '새 목표' }).first();
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await expect(dialog).toBeVisible();

    await chooseCompetition(dialog, 'cm40');
    await choosePace(dialog);
    await dialog.getByRole('button', { name: '이름과 가치 기준' }).click();

    // 이름 칸의 글자를 끌어 고르다가 창 밖에서 뗀다
    const name = dialog.getByLabel('이름');
    await name.fill('글자 끌어 고르기');
    const box = (await name.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(5, 5, { steps: 4 });
    await page.mouse.up();
    await expect(dialog).toBeVisible();
    await expect(name).toBeFocused();

    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('명령 팔레트', async ({ page }) => {
    await page.goto('./#/goal');
    const trigger = page.getByRole('button', { name: '새 목표' }).first();
    // 자료를 읽는 동안은 꺼져 있어 초점을 받지 못한다
    await expect(trigger).toBeEnabled();
    await trigger.focus();
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: '명령 팔레트' });
    await expect(palette).toBeVisible();
    await page.mouse.click(5, page.viewportSize()!.height - 5);
    await expect(palette).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('폰의 서랍', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#/future');
    const trigger = page.getByTestId('future-open-state').getByRole('button');
    await trigger.click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await page.mouse.click(195, 20);
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe('첫 단추가 접힌 아래에 있어도 본문은 맨 위에서 열린다', () => {
  /** 본문 앞에 긴 글이 있는 것처럼 첫 포커스 가능 요소를 화면 아래로 민다 */
  const pushDown = (page: Page, body: string) =>
    page.addStyleTag({
      content: `${body}::before { content: ''; display: block; height: 2000px }`,
    });
  const scrollTop = (body: Locator) => body.evaluate((el) => el.scrollTop);

  for (const width of [1440, 390])
    test(`서랍(${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('./#/future');
      await pushDown(page, '.uma-drawer__body');
      const trigger = page.getByTestId('future-open-state').getByRole('button');
      await trigger.focus();
      await page.keyboard.press('Enter');
      const drawer = page.getByRole('dialog');
      await expect(drawer).toBeVisible();
      await expect(drawer).toHaveAccessibleName(/.+/);
      const body = drawer.locator('.uma-drawer__body');
      await expect(body).toBeFocused();
      expect(await scrollTop(body)).toBe(0);

      // 키보드로 바로 읽어 내려가고, Tab은 본문의 첫 요소로 간다
      await page.keyboard.press('PageDown');
      await expect.poll(() => scrollTop(body)).toBeGreaterThan(0);
      await page.keyboard.press('Tab');
      expect(
        await body.evaluate(
          (el) => el !== document.activeElement && el.contains(document.activeElement),
        ),
      ).toBe(true);

      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(trigger).toBeFocused();
    });

  test('대화상자. 포커스는 앞뒤 어느 쪽으로도 새지 않는다', async ({ page }) => {
    await page.goto('./#/goal');
    await pushDown(page, '.uma-dialog__body');
    const trigger = page.getByRole('button', { name: '새 목표' }).first();
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    const body = dialog.locator('.uma-dialog__body');
    await expect(body).toBeFocused();
    expect(await scrollTop(body)).toBe(0);

    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: '닫기' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

/** 회차 둘에 인자 count개씩 든 재획득 묶음을 저장소에 넣고 인자별 표를 편다 */
async function openMatrix(page: Page, count: number) {
  await page.goto('./#/factors/reroll');
  await expect(page.getByRole('heading', { level: 1, name: /^재획득 비교/ })).toBeVisible();
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve, reject) => {
        const at = '2026-12-23T00:00:00.000Z';
        const factors = Array.from({ length: n }, (_, i) => ({
          id: `f${i}`,
          name: `시험 인자 ${i + 1}`,
          stars: 1,
          reviewed: true,
          sources: [],
        }));
        const round = (r: number) => ({
          round: r,
          factors,
          complete: true,
          source: 'manual',
          updatedAt: at,
        });
        const reroll = {
          id: 'e2e',
          name: '시험 묶음',
          rounds: [round(0), round(1)],
          keptRound: null,
          individualId: null,
          createdAt: at,
          updatedAt: at,
        };
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('records', 'readwrite');
          tx.objectStore('records').put(reroll, ['factors.rerolls', 'e2e']);
          tx.oncomplete = () => (open.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
      }),
    count,
  );
  await page.goto('./#/factors/reroll/e2e');
  await page.reload();
  await page.getByRole('button', { name: '인자별로 보기' }).click();
  const table = page.getByRole('table', { name: '인자별로 보기' });
  await expect(table).toBeVisible();
  return table.locator('xpath=..');
}

test.describe('표를 키보드로 스크롤한다(D161)', () => {
  test('넘치는데 누를 것이 없으면 표 이름으로 포커스를 받는다', async ({ page }) => {
    const area = await openMatrix(page, 40);
    await expect(area).toHaveRole('group');
    await expect(area).toHaveAccessibleName('인자별로 보기');
    await page.getByRole('button', { name: '인자별로 보기' }).focus();
    await page.keyboard.press('Tab');
    await expect(area).toBeFocused();
    await page.keyboard.press('PageDown');
    await expect.poll(() => area.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const { violations } = await new AxeBuilder({ page })
      .withRules(['scrollable-region-focusable'])
      .analyze();
    expect(violations).toEqual([]);

    // 창이 커져 다 보이면 탭 멈춤도 사라진다
    await page.setViewportSize({ width: 1280, height: 4000 });
    await expect(area).not.toHaveAttribute('tabindex');
    await expect(area).not.toHaveAttribute('role');
  });

  test('다 보이는 표와 행을 누를 수 있는 표에는 탭 멈춤을 더하지 않는다', async ({ page }) => {
    await expect(await openMatrix(page, 3)).not.toHaveAttribute('tabindex');
    await page.goto('./#/skills');
    const table = page.getByRole('table', { name: '스킬 도감' });
    await expect(table.getByRole('row').nth(5)).toBeVisible();
    const area = table.locator('xpath=..');
    expect(await area.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await expect(area).not.toHaveAttribute('tabindex');
  });
});
