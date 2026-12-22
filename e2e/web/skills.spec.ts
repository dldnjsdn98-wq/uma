import { expect, test, type Page } from '@playwright/test';

/** IndexedDB에 저장된 현재 목표의 필수(goal.state). 저장이 끝나기 전에 새로고침하지 않으려고 쓴다 */
const storedGoalRequired = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[] | null>((resolve, reject) => {
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result
            .transaction('records')
            .objectStore('records')
            .get(['goal.state', '']);
          req.onsuccess = () => {
            type GoalState = {
              activeId: string | null;
              goals: { id: string; adjustments: { required: string[] } }[];
            };
            // 저장 형식이 { value } 래퍼일 수도, 값 그대로일 수도 있다
            const rec = req.result as (GoalState & { value?: GoalState }) | undefined;
            const s = rec?.value ?? rec;
            resolve(s?.goals.find((g) => g.id === s.activeId)?.adjustments.required ?? null);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );

test.describe('스킬 도감', () => {
  test('2,000개 넘는 목록을 가상 스크롤로 그리고, 판정·북마크·상세가 동작한다', async ({
    page,
  }) => {
    await page.goto('./#/skills');
    await expect(page.getByRole('heading', { level: 1, name: '스킬 도감' })).toBeVisible();
    await expect(page.getByTestId('race-summary')).toContainText('m');

    await page.getByRole('button', { name: '한국어 미확인 포함' }).click();
    await expect(page.getByTestId('skill-count')).toHaveText(/^2,2\d\d개$/);

    const rows = page.locator('.uma-table tbody tr[data-row]');
    expect(await rows.count()).toBeLessThan(100);

    // 끝까지 스크롤: 마지막 행이 그려지고, 그린 행 수는 여전히 적다
    const wrap = page.locator('.uma-table-wrap').first();
    const started = Date.now();
    await wrap.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(rows.last()).toHaveAttribute('aria-rowindex', /^22\d\d$/);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(await rows.count()).toBeLessThan(100);
    await wrap.evaluate((el) => (el.scrollTop = 0));

    // 검색 → 상세 패널
    await page.getByRole('searchbox', { name: '스킬 검색' }).fill('시계(우) 방향◎');
    await expect(page.getByTestId('skill-count')).toHaveText('1개');
    await page.getByRole('button', { name: /북마크$/ }).click();
    await expect(page.getByRole('button', { name: /북마크$/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('cell', { name: '시계(우) 방향◎', exact: true }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('효과');
    await expect(drawer).toContainText('회전 = 우회전');

    // 북마크는 새로고침해도 남는다
    await page.reload();
    await page.getByRole('button', { name: /^북마크, 필수/ }).click();
    await expect(page.getByTestId('skill-count')).toHaveText('1개');
  });

  test('상세: 재발동 간격과 출처 링크(SKL-04)', async ({ page }) => {
    await page.goto('./#/skills');
    await page.getByRole('searchbox', { name: '스킬 검색' }).fill('코너 달인○');
    await expect(page.getByTestId('skill-count')).toHaveText('1개');
    await page.getByRole('cell', { name: '코너 달인○', exact: true }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('재발동 간격');
    await expect(drawer).toContainText(/30초\(\d+m 기준 [\d.]+초\)/);
    const link = drawer.getByRole('link', { name: /GameTora/ }).first();
    await expect(link).toHaveAttribute('href', /^https:\/\/gametora\.com\//);
    await expect(link).toHaveAttribute('target', '_blank');
  });

  test('상세: 긴 조건과 원문이 패널 밖으로 잘리지 않는다(D45)', async ({ page }) => {
    await page.goto('./#/skills');
    await page.getByRole('searchbox', { name: '스킬 검색' }).fill('저편, 그 너머로');
    await page.locator('.uma-table .skills-name').first().click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.locator('code').first()).toContainText('is_finalcorner');
    const overflow = await drawer
      .locator('.uma-drawer__body')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBe(0);
  });

  test('북마크·필수: 목표가 생기면 이어받고, 목표의 필수를 고친다(SKL-03)', async ({ page }) => {
    const name = '시계(우) 방향◎';
    const find = async () => {
      await page.getByRole('searchbox', { name: '스킬 검색' }).fill(name);
      await expect(page.getByTestId('skill-count')).toHaveText('1개');
    };
    const bookmark = () => page.getByRole('button', { name: `${name} 북마크`, exact: true });
    const required = () => page.getByRole('checkbox', { name: `${name} 필수` });

    // 1) 목표 없이 북마크·필수
    await page.goto('./#/skills');
    await find();
    await bookmark().click();
    await required().check();

    // 2) 목표를 만든다
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await dialog.getByLabel('대회').selectOption('cm39');
    await dialog.getByLabel('이름').fill('한신');
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByTestId('goal-chip')).toContainText('한신');

    // 3) 새 목표는 북마크(base)와 필수 시작값(base.required)을 이어받는다
    await page.goto('./#/skills');
    await find();
    await expect(bookmark()).toHaveAttribute('aria-pressed', 'true');
    await expect(required()).toBeChecked();

    // 4) 목표에서 필수를 끄면 목표에 저장되고, 새로고침해도 다시 넣지 않는다
    await required().uncheck();
    await expect(required()).not.toBeChecked();
    await expect.poll(() => storedGoalRequired(page)).toEqual([]);
    await page.reload();
    await find();
    await expect(required()).not.toBeChecked();
    await expect(bookmark()).toHaveAttribute('aria-pressed', 'true');
  });
});
