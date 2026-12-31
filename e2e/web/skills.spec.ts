import { expect, test, type Locator, type Page } from '@playwright/test';
import { saveNewGoal, storedRecord } from '../helpers.ts';

interface GoalState {
  activeId: string | null;
  goals: { id: string; adjustments: { required: string[] } }[];
}

/** 저장된 현재 목표의 필수(goal.state) */
async function storedGoalRequired(page: Page) {
  // 저장 형식이 { value } 래퍼일 수도, 값 그대로일 수도 있다
  const rec = await storedRecord<GoalState & { value?: GoalState }>(page, 'goal.state');
  const s = rec?.value ?? rec;
  return s?.goals.find((g) => g.id === s.activeId)?.adjustments.required ?? null;
}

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

  test('폰: 금지 스킬 이름과 판정 이유를 눌러서 읽는다(D63) @phone', async ({ page, isMobile }) => {
    const press = (target: Locator) => (isMobile ? target.tap() : target.click());
    await page.goto('./#/skills');
    // 목표가 없으면 대회와 각질은 접힌 줄 안에 있다
    await press(page.getByRole('button', { name: /선행$/ }));
    await page.getByRole('combobox', { name: '대회' }).selectOption('cm39');
    const toggle = page.getByRole('button', { name: /^금지 스킬 \d+종$/ });
    const names = page.getByTestId('race-summary').getByText('앞지르기 금지');
    await expect(names).toBeHidden();
    await press(toggle);
    await expect(names).toBeVisible();
    // 글이 화면 밖으로 잘리지 않는다
    const box = (await names.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await press(toggle);
    await expect(names).toBeHidden();

    await page.getByRole('searchbox', { name: '스킬 검색' }).fill('앞지르기 금지');
    await press(page.locator('.uma-table .skills-name').first());
    await expect(page.getByRole('dialog')).toContainText('이 대회에서 금지된 스킬이에요');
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
    await saveNewGoal(page, 'cm39', '한신');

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

  test('목표를 지우고 새 목표를 만든 뒤 되돌려도 북마크와 뺀 필수가 그대로다(D261)', async ({
    page,
  }) => {
    const name = '시계(우) 방향◎';
    const find = async () => {
      await page.getByRole('searchbox', { name: '스킬 검색' }).fill(name);
      await expect(page.getByTestId('skill-count')).toHaveText('1개');
    };
    const bookmark = page.getByRole('button', { name: `${name} 북마크`, exact: true });
    const required = page.getByRole('checkbox', { name: `${name} 필수` });
    const go = (path: string) => page.evaluate((h) => (location.hash = h), path);

    // 도감의 기본 세트에는 북마크와 필수, 목표에서는 둘 다 뺀다
    await page.goto('./#/skills');
    await find();
    await bookmark.click();
    await required.check();
    await go('/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await go('/skills');
    await expect(required).toBeChecked();
    await required.uncheck();
    await bookmark.click();
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false');

    await go('/goal');
    await page.getByRole('button', { name: '삭제', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click();
    await saveNewGoal(page, 'cm40', '교토');
    await page.getByRole('button', { name: '되돌리기' }).click();
    // 되돌린 목표로 바꾼다
    await page.getByTestId('goal-chip').click();
    await page.getByRole('dialog').getByText('한신').click();
    await expect(page.getByTestId('goal-chip')).toContainText('한신');

    await go('/skills');
    await expect(required).not.toBeChecked();
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  });

  test('폰: 첫 화면에서 스킬이 여러 줄 보이고, 별과 필수를 바로 누른다(T30) @phone', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, '폰 배치');
    await page.goto('./#/skills');
    const rows = page.locator('.uma-table tbody tr[data-row]');
    await expect(rows.first()).toBeVisible();
    // 목록이 화면 위쪽 2/3 안에서 시작하고, 줄 하나가 누르는 자리 하나 높이(44)에 여백만 더한 만큼이다
    const height = page.viewportSize()!.height;
    expect((await page.locator('.uma-table-wrap').boundingBox())!.y).toBeLessThan(height * 0.67);
    expect((await rows.first().boundingBox())!.height).toBeLessThan(64);
    // 이름, 판정, 분류, Pt가 모두 한 줄 안에 있다
    await expect(rows.first()).toContainText(/(일반|레어|고유|진화|계승), Pt/);

    const star = rows.first().getByRole('button', { name: /북마크$/ });
    const required = rows.first().getByRole('checkbox', { name: /필수$/ });
    await star.tap();
    await required.tap();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(required).toBeChecked();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('별과 필수: 누른 줄이 그 자리에 있어 다시 누르면 원래대로 돌아온다(D475) @phone', async ({
    page,
  }) => {
    const rows = page.locator('.uma-table tbody tr[data-row]');
    // 둘째 줄: 폰에서도 아래 메뉴에 가리지 않는다. 옮겨 가면 첫 줄이 된다
    const check = async () => {
      await expect(rows.nth(1)).toBeVisible();
      const name = (await rows.nth(1).locator('.skills-name').textContent())!;
      for (const [role, state] of [
        ['button', 'aria-pressed'],
        ['checkbox', 'checked'],
      ] as const) {
        const control = rows.nth(1).getByRole(role);
        await control.scrollIntoViewIfNeeded();
        const box = (await control.boundingBox())!;
        const press = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        const on = () =>
          control.evaluate(
            (el, s) =>
              s === 'checked' ? (el as HTMLInputElement).checked : el.getAttribute(s) === 'true',
            state,
          );
        await press();
        await expect.poll(on).toBe(true);
        // 저장과 목표 다시 계산이 끝난 뒤에도 그 줄이다
        await page.waitForTimeout(700);
        await expect(rows.nth(1).locator('.skills-name')).toHaveText(name);
        await press();
        await expect.poll(on).toBe(false);
        await page.waitForTimeout(700);
        await expect(rows.nth(1).locator('.skills-name')).toHaveText(name);
      }
      await expect(page.getByRole('button', { name: /^북마크, 필수/ })).toContainText('0');
    };
    await page.goto('./#/skills');
    await check();
    // 목표가 있으면 필수를 누를 때 목표를 다시 계산한다
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39', '한신');
    await page.goto('./#/skills');
    await check();
  });
});
