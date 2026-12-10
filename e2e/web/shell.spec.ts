import { expect, test, type Page } from '@playwright/test';

/** IndexedDB에 저장된 앱 설정(shell.settings)을 읽는다. 저장이 끝나기 전에 새로고침하지 않으려고 쓴다. */
const storedSettings = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result
            .transaction('records')
            .objectStore('records')
            .get(['shell.settings', '']);
          req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
          req.onerror = () => reject(req.error);
        };
      }),
  );

test.describe('웹판 셸', () => {
  test('첫 화면 → 메뉴 첫 기능, 메뉴 이동, 새로고침해도 유지', async ({ page }) => {
    await page.goto('./');
    // 첫 화면은 메뉴의 첫 기능(order 순). 기능이 늘어도 깨지지 않게 메뉴에서 읽는다
    const first = page.locator('.uma-shell-nav a[href^="#/"]').first();
    const firstHref = (await first.getAttribute('href'))!;
    const firstRoute = new RegExp(`${firstHref.replace(/[/#]/g, '\\$&')}$`);
    await expect(page).toHaveURL(firstRoute);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.getByRole('banner').getByRole('link', { name: '설정' }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();

    // 뒤로가기
    await page.goBack();
    await expect(page).toHaveURL(firstRoute);
  });

  test('/로 다시 들어오면 마지막 화면', async ({ page }) => {
    await page.goto('./#/settings');
    await expect(page.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();
    await expect.poll(async () => (await storedSettings(page))?.lastRoute).toBe('/settings');
    await page.goto('./');
    await expect(page).toHaveURL(/#\/settings$/);
  });

  test('샘플 store: 저장 → 새로고침 → 복원', async ({ page }) => {
    await page.goto('./#/example/store');
    await page.getByTestId('memo-input').fill('E2E 메모');
    await page.getByRole('button', { name: '저장' }).click();
    await expect(page.getByRole('status')).toContainText('저장됨'); // 저장이 끝난 뒤에 뜬다
    await page.reload();
    await expect(page.getByTestId('memo-input')).toHaveValue('E2E 메모');
    await expect(page.getByText('저장 1회')).toBeVisible();
  });

  test('intent 버스', async ({ page }) => {
    await page.goto('./#/example/intent');
    await page.getByRole('button', { name: '_example.echo 보내기' }).click();
    await expect(page.getByTestId('echo-result')).toContainText('안녕');
  });

  test('대화상자 중첩·ESC', async ({ page }) => {
    await page.goto('./#/example/components');
    await page.getByRole('button', { name: '대화상자' }).click();
    await page.getByRole('button', { name: '안쪽 열기' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('설정: 다크 테마가 저장된다', async ({ page }) => {
    await page.goto('./#/settings');
    await page.getByRole('radio', { name: '어둡게' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(async () => (await storedSettings(page))?.colorMode).toBe('dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('없는 화면', async ({ page }) => {
    await page.goto('./#/nope');
    await expect(page.getByText('없는 화면이에요')).toBeVisible();
  });

  test('명령 팔레트: Ctrl+K로 열어 이동', async ({ page }) => {
    await page.goto('./#/example');
    await expect(page.getByRole('heading', { level: 1, name: '샘플 기능' })).toBeVisible();
    await page.keyboard.press('Control+K');
    const input = page.getByRole('combobox', { name: undefined }).last();
    await expect(page.getByRole('dialog', { name: '명령 팔레트' })).toBeVisible();
    await input.fill('ㅅㅈ'); // 초성: 설정
    // 초성 검색은 다른 명령(예: 영수증 ㅇㅅㅈ)도 함께 찾으므로 항목을 골라 실행한다
    const target = page.getByRole('option', { name: /설정/ });
    await expect(target).toBeVisible();
    await target.click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('사이드바 접기가 저장된다', async ({ page, isMobile }) => {
    test.skip(!!isMobile, '데스크톱 폭에서만');
    await page.goto('./#/example');
    await page.getByRole('button', { name: '사이드바 접기' }).click();
    await expect(page.locator('.uma-shell')).toHaveClass(/uma-shell--collapsed/);
    await expect.poll(async () => (await storedSettings(page))?.sidebarCollapsed).toBe(true);
    await page.reload();
    await expect(page.locator('.uma-shell')).toHaveClass(/uma-shell--collapsed/);
    await page.getByRole('button', { name: '사이드바 펴기' }).click();
  });

  test('UI 갤러리: 상세 드로어 열고 ESC로 닫기', async ({ page }) => {
    await page.goto('./#/ui-gallery');
    await expect(page.getByRole('heading', { level: 1, name: /UI 갤러리/ })).toBeVisible();
    await page.getByRole('button', { name: '상세 드로어' }).click();
    await expect(page.getByRole('dialog', { name: '직선 가속' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('폰 화면: 하단 탭과 더보기 메뉴 @phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, '폰 프로젝트에서만');
    await page.goto('./#/settings');
    const tabs = page.locator('.uma-shell-tabs');
    await expect(tabs).toBeVisible();
    await expect(page.locator('.uma-shell-side')).toBeHidden();
    await tabs.getByRole('button', { name: '더보기' }).click();
    await page.getByRole('dialog').getByRole('link', { name: '샘플 기능' }).click();
    await expect(page).toHaveURL(/#\/example$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
