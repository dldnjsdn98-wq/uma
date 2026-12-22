import { expect, test } from '@playwright/test';

/** 인자작 덱(T07): 본육성 덱의 획득 가능 스킬 드로어(DECK-05) — 넓은 화면과 폰 화면 모두 */
test.describe('인자작 덱', () => {
  test('챙길 스킬을 담으면 경우와 고를 선택지를 보여 주고, 적용하면 덱에 고정한다(DECK-14) @phone', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await dialog.getByLabel('대회').selectOption('cm39');
    await dialog.getByLabel('이름').fill('한신');
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByTestId('goal-chip')).toContainText('한신');

    await page.goto('./#/deck');
    await page.getByRole('button', { name: '챙길 스킬로 카드 찾기' }).click();
    // 두 스킬 모두 카시모토 리코의 외출 제안에서 갈린다(고독한 늑대를 고르면 외출이 끊긴다)
    const search = page.getByRole('combobox', { name: '챙길 스킬' });
    for (const name of ['일진광풍', '고독한 늑대']) {
      await search.fill(name);
      await page.getByRole('option', { name, exact: true }).click();
    }
    await expect(page.getByRole('heading', { name: /^경우 [1-9]/ })).toBeVisible();
    await page.getByRole('button', { name: '덱에 적용' }).click();
    await expect(page.getByText('덱에 적용됨')).toBeVisible();
    const cards = page.getByRole('group', { name: /^추천 덱/ });
    await expect(cards.getByText('고정').first()).toBeVisible();
  });

  test('본육성 덱: 카드를 넣으면 획득 가능 스킬 드로어가 열리고 화면 안에 들어온다 @phone', async ({
    page,
    isMobile,
  }) => {
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await dialog.getByLabel('대회').selectOption('cm39');
    await dialog.getByLabel('이름').fill('한신');
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByTestId('goal-chip')).toContainText('한신');

    await page.goto('./#/deck');
    await page.getByRole('tab', { name: '본육성 덱' }).click();
    // R 카드는 항상 보유: 유형 필터(근성)로 좁힌 뒤 1번에 넣는다
    await page.getByRole('group', { name: '유형' }).getByRole('button', { name: '근성' }).click();
    const picker = page.getByPlaceholder('서포트 이름').first();
    await picker.fill('스페셜 위크');
    await page.keyboard.press('Enter');
    const open = page.getByRole('button', { name: /획득 가능 스킬 [1-9]/ });
    await expect(open).toBeVisible();
    await open.click();

    const drawer = page.getByRole('dialog', { name: /본육성 획득 가능 스킬/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.deck-line').first()).toBeVisible();
    // 드로어가 화면 폭을 넘지 않는다(폰에서는 아래 시트)
    // (열릴 때 미끄러져 들어오므로 자리를 잡을 때까지 기다린다)
    const vw = page.viewportSize()!.width;
    await expect
      .poll(async () => {
        const b = (await drawer.boundingBox())!;
        return b.x >= 0 && b.x + b.width <= vw + 1;
      })
      .toBe(true);
    if (isMobile) expect((await drawer.boundingBox())!.width).toBeGreaterThan(vw * 0.9);

    // 결과 안 검색
    await drawer.getByRole('searchbox', { name: '스킬 검색' }).fill('존재하지않는스킬');
    await expect(drawer.getByText('조건에 맞는 스킬이 없어요')).toBeVisible();

    // ESC: 검색어가 있으면 먼저 지우고(드로어는 그대로), 한 번 더 누르면 드로어가 닫힌다
    await page.keyboard.press('Escape');
    await expect(drawer.getByRole('searchbox', { name: '스킬 검색' })).toHaveValue('');
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  });

  test('보유 데이터를 불러오지 못하면 멈추지 않고 원인과 다시 시도를 보여 준다(UIUX #01)', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await dialog.getByLabel('대회').selectOption('cm39');
    await dialog.getByLabel('이름').fill('한신');
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByTestId('goal-chip')).toContainText('한신');

    // [다시 시도]를 누르기 전까지만 보유 데이터(돌파 표)를 막는다. 화면이 보유를 스스로 한 번 더
    // 읽어서, 먼저 풀어 두면 누르기 전에 버튼이 사라질 수 있다(D8)
    await page.route('**/data/limit-break.json', async (route) => {
      const clicked = await page
        .evaluate(() => 'retried' in document.documentElement.dataset)
        .catch(() => false); // 새로고침 중이면 아직 누르기 전이다
      await (clicked ? route.continue() : route.abort());
    });
    await page.goto('./#/deck');
    await page.reload();
    const retry = page.getByRole('button', { name: '다시 시도' });
    await expect(page.getByText('보유 데이터를 불러오지 못했어요')).toBeVisible();
    await page.evaluate(() =>
      document.addEventListener(
        'click',
        () => (document.documentElement.dataset.retried = ''),
        true,
      ),
    );

    // 스스로 다시 읽던 요청이 끝난 뒤 눌러, 그 요청이 아니라 누른 것으로 복구되는지 본다
    await page.waitForLoadState('networkidle');
    await retry.click();
    await expect(page.getByRole('tab', { name: '본육성 덱' })).toBeVisible();
  });
});
