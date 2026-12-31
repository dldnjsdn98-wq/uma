import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { chooseCompetition, choosePace, openNewGoal, saveNewGoal } from '../helpers.ts';

test.describe('목표', () => {
  test('목표를 만들면 상단 칩·핵심 스킬이 보이고, 바꾸면 스킬 도감 판정이 바로 바뀐다', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await expect(page.getByRole('heading', { level: 1, name: '목표' })).toBeVisible();

    // 1) 11월 챔미(한신 2200, 우회전) 선행
    await saveNewGoal(page, 'cm39', '한신'); // 11월 챔미 CLASSIC
    await expect(page.getByTestId('goal-chip')).toContainText('한신, 선행');
    await expect(page.getByTestId('goal-summary')).toContainText('2200m');
    await expect(page.getByRole('table', { name: '핵심 스킬' })).toBeVisible();

    // 왜 이 등급인가
    await page.getByRole('table', { name: '핵심 스킬' }).locator('tbody tr').first().click();
    await expect(page.getByTestId('why-drawer')).toContainText(/마신/);
    // 조건 이름은 한국어로(is_overtake 같은 원문 키가 보이지 않는다)
    await expect(page.getByTestId('why-drawer')).not.toContainText(/[a-z]+_[a-z]+/);
    await page.keyboard.press('Escape');

    // 2) 좌회전 코스 목표(레이스: 도쿄 잔디 2400)
    const d2 = await openNewGoal(page);
    await d2.getByRole('button', { name: '레이스로 정하기' }).click();
    await d2.getByLabel('경기장').selectOption('10006'); // 도쿄
    await d2.getByLabel('코스').selectOption('10606'); // 잔디 2400m
    await d2.getByRole('button', { name: '이 레이스로 정하기' }).click();
    await choosePace(d2);
    await d2.getByRole('button', { name: '이름과 가치 기준' }).click();
    await d2.getByLabel('이름').fill('도쿄');
    await d2.getByRole('button', { name: '이 목표로 정하기' }).click();
    await expect(page.getByTestId('goal-chip')).toContainText('도쿄');

    // 스킬 도감: 목표의 조건으로 판정(좌회전 → 시계(우) 방향◎ 불일치)
    await page.goto('./#/skills');
    await expect(page.getByTestId('race-summary')).toContainText('도쿄');
    await page.getByRole('searchbox', { name: '스킬 검색' }).fill('시계(우) 방향◎');
    const row = page.locator('.uma-table tbody tr[data-row]').first();
    await expect(row).toContainText('불일치');

    // 상단 칩으로 첫 목표로 전환 → 같은 행이 바로 적합으로
    await page.getByTestId('goal-chip').click();
    await page.getByRole('menuitemradio', { name: '한신' }).click();
    await expect(page.getByTestId('race-summary')).toContainText('한신');
    await expect(row).not.toContainText('불일치');
  });
});

test('목표 편집에서 육성할 우마무스메를 고른다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, 'cm39');
  await choosePace(dialog);
  const picker = dialog.getByTestId('runner-picker');
  await expect(picker).toContainText('미정');
  await picker.getByRole('combobox').fill('스페셜');
  await page.getByRole('listbox').getByRole('option').first().click();
  await expect(picker).not.toContainText('미정');
  const chosen = (await picker.locator('.uma-strong').textContent())!;
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  await expect(page.getByTestId('goal-chip')).toBeVisible();
  // 다시 열면 고른 값이 남아 있다
  await page.getByRole('button', { name: '수정' }).click();
  await expect(
    page.getByRole('dialog', { name: '목표 수정' }).getByTestId('runner-picker'),
  ).toContainText(chosen);
});

test('육성할 우마무스메의 고유가 요구하는 스킬은 핵심이고 이유를 보여 준다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, 'cm40');
  await choosePace(dialog, '선입');
  await dialog.getByTestId('runner-picker').getByRole('combobox').fill('스틸 인 러브');
  await page.getByRole('listbox').getByRole('option').first().click();
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  const row = page
    .getByRole('table', { name: '핵심 스킬' })
    .locator('tbody tr', { hasText: '충동' });
  await row.click();
  await expect(page.getByTestId('why-drawer')).toContainText('스킬이 발동하려면 필요해요');
});

test('새 목표에서 고른 가치 기준이 저장된다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, 'cm39');
  await choosePace(dialog);
  await dialog.getByRole('button', { name: '이름과 가치 기준' }).click();
  await dialog.getByRole('combobox', { name: '가치 기준' }).selectOption('heuristic');
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  await expect(page.getByTestId('goal-summary')).toBeVisible();

  await page.getByRole('button', { name: '수정' }).click();
  const edit = page.getByRole('dialog', { name: '목표 수정' });
  await edit.getByRole('button', { name: '가치 기준' }).click();
  await expect(edit.getByRole('combobox', { name: '가치 기준' })).toHaveValue('heuristic');
});

test('온존 극한 모드를 켜면 필요 회복이 줄어든다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, 'cm42');
  await choosePace(dialog);
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  const stat = page.locator('.uma-stat', { hasText: '필요 회복' }).locator('.uma-stat__value');
  await expect(stat).toContainText('5.8');
  await page.getByRole('button', { name: '균형 규칙' }).click();
  await page.getByRole('switch', { name: '온존 극한 모드' }).click();
  await expect(stat).toContainText('2.3');
});

test('보유 카드 중 목표에 맞는 육성 우마무스메를 추천한다', async ({ page }) => {
  // 보유 등록(스페셜 위크 의상 하나)
  await page.goto('./#/collection/cards');
  await page.getByRole('searchbox', { name: '이름, 의상, ID 검색' }).fill('스페셜위크');
  const first = page.getByTestId('card-grid').getByRole('button').first();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');

  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, 'cm39');
  await choosePace(dialog);
  const chips = dialog.getByTestId('runner-suggestion');
  await expect(chips.first()).toBeVisible();
  await chips.first().getByRole('button').click();
  await expect(dialog.getByTestId('runner-picker').locator('.uma-strong')).toContainText(
    '스페셜 위크',
  );
});

test('레이스 이름으로 목표를 고르면 이름과 코스가 채워진다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await dialog.getByRole('button', { name: '레이스로 정하기' }).click();
  await dialog.getByRole('combobox', { name: '레이스 검색' }).fill('타카라즈카');
  await page
    .getByRole('listbox')
    .getByRole('option', { name: /타카라즈카 기념.*한신/ })
    .click();
  await expect(dialog.getByLabel('코스')).toHaveValue('10906');
  await dialog.getByRole('button', { name: '이 레이스로 정하기' }).click();
  await choosePace(dialog);
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  await expect(page.getByTestId('goal-chip')).toContainText('타카라즈카 기념');
  await expect(page.getByTestId('goal-summary')).toContainText('타카라즈카 기념');
});

test('직접 입력 목표의 거리를 키보드로 칠 수 있다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await dialog.getByRole('button', { name: '조건 직접 입력하기' }).click();
  const distance = dialog.getByLabel('거리');
  await distance.press('ControlOrMeta+a');
  await distance.pressSequentially('1800');
  await expect(distance).toHaveValue('1800');
  await dialog.getByRole('button', { name: '이 조건으로 정하기' }).click();
  await choosePace(dialog);
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  await expect(page.getByTestId('goal-summary')).toContainText('1800m');

  // 범위를 벗어난 값은 칸을 떠날 때 맞춰지고, 바로 저장해도 맞춘 값이 저장된다
  await page.getByRole('button', { name: '수정' }).click();
  const edit = page.getByRole('dialog', { name: '목표 수정' });
  await edit.getByLabel('거리').press('ControlOrMeta+a');
  await edit.getByLabel('거리').pressSequentially('9000');
  await edit.getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('goal-summary')).toContainText('4000m');
});

for (const [name, options] of [
  ['데스크톱', { viewport: { width: 1440, height: 900 } }],
  ['폰 터치', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
] as const)
  test(`금지 스킬 목록과 공략 기준 설명을 눌러서 연다(${name})`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ ...options, baseURL });
    const page = await context.newPage();
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm39');

    const summary = page.getByTestId('goal-summary');
    for (const [label, text] of [
      ['금지 스킬 목록', /, .+, /],
      ['공략 기준', /공략의 우선순위 \d+개를 핵심으로 써요/],
    ] as const) {
      const icon = summary.getByRole('button', { name: label, exact: true });
      const tip = summary.getByRole('tooltip').filter({ hasText: text });
      await expect(tip).toHaveCount(0);
      if ('hasTouch' in options) await icon.tap();
      else await icon.click();
      await expect(tip).toBeVisible();
      await expect(tip).not.toContainText(/\w+\/\w+/); // 공략 파일 키(cm39/campaign)를 보이지 않는다
      // 화면 밖으로 잘리지 않는다
      const box = (await tip.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(options.viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(options.viewport.height);
      await page.keyboard.press('Escape');
      await expect(tip).toHaveCount(0);
    }
    await context.close();
  });

test('자동으로 붙은 이름은 목표를 고치면 따라 바뀌고, 직접 지은 이름은 그대로다', async ({
  page,
}) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm39');
  const chip = page.getByTestId('goal-chip');
  await expect(chip).toHaveText('11월 챔피언스 미팅 CLASSIC, 선행');

  const edit = async (competitionId: string, pace: string, name?: string) => {
    await page.getByRole('button', { name: '수정' }).click();
    const dialog = page.getByRole('dialog', { name: '목표 수정' });
    await dialog.getByLabel('대회').selectOption(competitionId);
    await dialog.getByRole('radio', { name: pace, exact: true }).click();
    if (name) await dialog.getByLabel('이름').fill(name);
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(dialog).toBeHidden();
  };
  await edit('cm38', '추입');
  await expect(chip).toHaveText('10월 챔피언스 미팅 CLASSIC, 추입');

  await edit('cm38', '추입', '우리 팀');
  await edit('cm39', '선행');
  await expect(chip).toContainText('우리 팀');
});

for (const [name, viewport] of [
  ['데스크톱', { width: 1280, height: 800 }],
  ['폰', { width: 390, height: 844 }],
] as const)
  test(`목표를 여러 개 골라 지우고 한 번에 되돌린다(${name})`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      viewport,
      baseURL,
      hasTouch: name === '폰',
      isMobile: name === '폰',
    });
    const page = await context.newPage();
    await page.goto('./#/goal');
    for (const cm of ['cm38', 'cm39', 'cm40']) await saveNewGoal(page, cm);
    const chips = page.getByRole('group', { name: '목표 목록' }).getByRole('button');
    await expect(chips).toHaveCount(3);
    const before = await chips.allTextContents();

    await page.getByRole('button', { name: '삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '삭제할 목표' });
    await dialog.getByRole('checkbox', { name: before[0]! }).check();
    await dialog.getByRole('button', { name: '2개 삭제' }).click();
    await expect(chips).toHaveText([before[1]!]);

    // 새로 고쳐도 되돌린 목표가 남는다
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect(chips).toHaveText(before);
    await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(chips).toHaveText(before);
    await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await context.close();
  });

test('홈에서 와서 큰 버튼만 눌러 목표를 만든다 @phone', async ({ page }) => {
  await page.goto('./#/home');
  await page.getByRole('main').getByRole('button', { name: '목표 정하기' }).click();
  const dialog = page.getByRole('dialog', { name: '새 목표' });
  // 단계마다 물음과 큰 버튼이 첫 화면에 함께 보인다
  const press = async (question: string, label: string | RegExp) => {
    const heading = dialog.getByRole('heading', { name: question });
    await expect(heading).toBeInViewport({ ratio: 1 });
    const action = dialog.getByRole('button', { name: label });
    await expect(action).toBeInViewport({ ratio: 1 });
    // 창이 나타나는 중에는 반쯤 비쳐 대비가 낮게 재진다. 배경까지 다 나타난 뒤에 잰다
    await expect(async () => {
      const moving = await dialog.evaluate(
        (el) =>
          el
            .parentElement!.getAnimations({ subtree: true })
            .filter((a) => a.playState !== 'finished').length,
      );
      expect(moving).toBe(0);
    }).toPass();
    const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(violations).toEqual([]);
    await action.click();
  };
  await press('어느 대회를 준비할까요?', '이 대회로 정하기');
  await press('어떤 각질로 달릴까요?', '선행으로 정하기');

  // [이전]으로 돌아가 바꾸면 버튼도 따라 바뀐다
  await expect(dialog.getByRole('heading').locator(':focus')).toContainText('누구를 육성할까요?');
  await dialog.getByRole('button', { name: '이전' }).click();
  await dialog.getByRole('radio', { name: '도주', exact: true }).click();
  await press('어떤 각질로 달릴까요?', '도주로 정하기');
  await press('누구를 육성할까요?', '이 목표로 정하기');

  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('goal-chip')).toContainText(', 도주');
  await expect(page.getByTestId('goal-summary')).toBeVisible();
});
