import { expect, test, type Page } from '@playwright/test';

/**
 * 첫 실행 둘러보기(APP-05). 다른 e2e는 자동화 브라우저라 둘러보기가 저절로 뜨지 않는다.
 * 여기서는 navigator.webdriver를 끄고 실제 사용자처럼 확인한다.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  });
});

const storedOnboarding = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result
            .transaction('records')
            .objectStore('records')
            .get(['shell.onboarding', '']);
          req.onsuccess = () => resolve(req.result as Record<string, unknown> | undefined);
          req.onerror = () => reject(req.error);
        };
      }),
  );

test.describe('첫 실행 둘러보기 @phone', () => {
  test('첫 실행에 보이고, 건너뛰면 새로고침 뒤 안 보이고, 설정에서 다시 본다', async ({ page }) => {
    await page.goto('./');
    const tour = page.getByRole('dialog', { name: '보유부터 등록해요' });
    await expect(tour).toBeVisible();
    // 포커스는 "다음" 버튼, 단계 안내는 스크린리더용 문장으로
    await expect(page.getByRole('button', { name: '다음' })).toBeFocused();
    await expect(page.getByText('1단계, 전체 4단계')).toHaveCount(1);

    await page.getByRole('button', { name: '건너뛰기' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedOnboarding(page))?.tourVersion).toBe(1);
    expect((await storedOnboarding(page))?.skipped).toBe(true);

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // 저장값을 읽은 뒤에도 뜨지 않는다
    await page.waitForTimeout(500);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.goto('./#/settings');
    await page.getByRole('button', { name: '다시 보기' }).click();
    await expect(page.getByRole('dialog', { name: '보유부터 등록해요' })).toBeVisible();
    for (const title of ['목표를 정해요', '덱과 가계도를 설계해요']) {
      await page.getByRole('button', { name: '다음' }).click();
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
    }
    await page.getByRole('button', { name: '다음' }).click();
    // 마지막 단계: 실시간 화면 인식(screenCapture)이 되면 "육성을 도와요", 아니면 "결과를 정리해요"
    await expect(page.getByRole('dialog', { name: /육성을 도와요|결과를 정리해요/ })).toBeVisible();
    await page.getByRole('button', { name: '시작하기' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await storedOnboarding(page))?.skipped).toBe(false);
  });

  test('Esc로 건너뛰고, 명령 팔레트로 다시 연다', async ({ page, isMobile }) => {
    await page.goto('./');
    await expect(page.getByRole('dialog', { name: '보유부터 등록해요' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('dialog', { name: '목표를 정해요' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    test.skip(!!isMobile, '명령 팔레트 단축키는 데스크톱 폭에서');
    await page.keyboard.press('Control+K');
    // 팔레트가 뜬 뒤 그 안의 입력칸에 쓴다(부하가 있을 때 다른 입력칸을 잡지 않게)
    const palette = page.getByRole('dialog', { name: '명령 팔레트' });
    await expect(palette).toBeVisible();
    const input = palette.getByRole('combobox');
    await expect(input).toBeFocused();
    await input.fill('둘러보기');
    const option = palette.getByRole('option', { name: /둘러보기 다시 보기/ });
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: '보유부터 등록해요' })).toBeVisible();
  });
});
