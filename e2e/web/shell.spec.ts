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

  test('개발용 샘플 기능은 출시판에 없다', async ({ page }) => {
    await page.goto('./#/example');
    await expect(page.getByText('없는 화면이에요')).toBeVisible();
    await expect(page.locator('.uma-shell-nav').getByText('샘플 기능')).toHaveCount(0);
  });

  test('설정: 다크 테마가 저장된다', async ({ page }) => {
    await page.goto('./#/settings');
    await page.getByRole('radio', { name: '어둡게' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(async () => (await storedSettings(page))?.colorMode).toBe('dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('설정 > 한국 서버 일정 보정: 날짜를 한 칸만 골라도 행이 남고, 다 채우면 적용된다', async ({
    page,
  }) => {
    await page.goto('./#/settings');
    const section = page.getByRole('region', { name: '한국 서버 일정 보정' });
    const status = section.getByTestId('kr-calibration-status');
    const rows = section.getByTestId('kr-calibration-pair');
    await expect(status).toHaveText('기본 모델 사용 중');

    await section.getByRole('button', { name: '추가' }).click();
    // 실기기 버그: 달력에서 한 칸만 고르면 저장소 다시 읽기 뒤 행이 사라졌다
    await rows.first().getByLabel('일본 날짜').fill('2025-09-01');
    await page.waitForTimeout(500); // IndexedDB 쓰기·변경 알림·다시 읽기가 지나가도록
    await expect(rows).toHaveCount(1);
    await expect(rows.first().getByLabel('일본 날짜')).toHaveValue('2025-09-01');
    await expect(status).toHaveText('기본 모델 사용 중');

    // 한국 날짜만 먼저 고른 두 번째 행도 남는다
    await section.getByRole('button', { name: '추가' }).click();
    await rows.nth(1).getByLabel('한국 날짜').fill('2026-12-20');
    await page.waitForTimeout(500);
    await expect(rows).toHaveCount(2);

    // 첫 행을 마저 채우면 그 쌍만 저장·적용된다
    await rows.first().getByLabel('한국 날짜').fill('2026-12-11');
    await expect(status).toHaveText('보정 1개 적용 중');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().getByText('기본보다 -10일')).toBeVisible();

    // 새로고침하면 완성된 쌍만 남는다
    await page.reload();
    await expect(status).toHaveText('보정 1개 적용 중');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().getByLabel('일본 날짜')).toHaveValue('2025-09-01');

    await section.getByRole('button', { name: '초기화' }).click();
    await expect(status).toHaveText('기본 모델 사용 중');
    await expect(rows).toHaveCount(0);
  });

  test('설정 > 정보: 데이터 출처·라이선스는 펼쳐서 보고, 전문 파일이 열린다', async ({ page }) => {
    await page.goto('./#/settings');
    await page.getByRole('button', { name: '데이터 출처' }).click();
    const sources = page.getByRole('list', { name: '데이터 출처' });
    for (const n of ['GameTora', 'ウマ娘.攻略.tools', '인벤', '우마무스메 일본 공식 공지'])
      await expect(sources.getByText(n, { exact: true })).toBeVisible();
    await expect(sources.getByText(/사용자 시트/)).toBeVisible();
    await expect(sources.getByText(/^확인 \d{4}-\d{2}-\d{2}$/).first()).toBeVisible();

    await page.getByRole('button', { name: '오픈소스 라이선스' }).click();
    const licenses = page.getByRole('list', { name: '오픈소스 라이선스' });
    await expect(licenses.getByText('Electron', { exact: true })).toHaveCount(0); // 웹판에는 없음
    const hrefs = await licenses
      .getByRole('link')
      .evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    expect(hrefs.length).toBeGreaterThanOrEqual(10);
    for (const href of hrefs) expect((await page.request.get(href)).ok(), href).toBe(true);
  });

  test('없는 화면', async ({ page }) => {
    await page.goto('./#/nope');
    await expect(page.getByText('없는 화면이에요')).toBeVisible();
  });

  test('명령 팔레트: Ctrl+K로 열어 이동', async ({ page }) => {
    await page.goto('./#/goal');
    await expect(page.getByRole('heading', { level: 1, name: '목표' })).toBeVisible();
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
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '사이드바 접기' }).click();
    await expect(page.locator('.uma-shell')).toHaveClass(/uma-shell--collapsed/);
    await expect.poll(async () => (await storedSettings(page))?.sidebarCollapsed).toBe(true);
    await page.reload();
    await expect(page.locator('.uma-shell')).toHaveClass(/uma-shell--collapsed/);
    await page.getByRole('button', { name: '사이드바 펴기' }).click();
  });

  test('상단 바: 폰에서도 목표 정하기와 현재 목표·각질 글자가 보인다(말줄임) @phone', async ({
    page,
  }) => {
    await page.goto('./#/goal');
    const none = page.locator('.uma-shell-top').getByRole('button', { name: '목표 정하기' });
    await expect(none.locator('.uma-shell-goal__text')).toBeVisible();
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await dialog.getByLabel('대회').selectOption('cm39');
    await dialog.getByLabel('이름').fill('12월 챔피언스 미팅 한신 2200m 선행 연습');
    await dialog.getByRole('button', { name: '저장' }).click();
    const chip = page.getByTestId('goal-chip');
    const text = chip.locator('.uma-shell-goal__text');
    await expect(text).toBeVisible();
    // 이름은 말줄임되어도 각질은 잘리지 않고 칩 안에 보인다
    const pace = chip.locator('.uma-shell-goal__pace');
    await expect(pace).toHaveText(', 선행');
    const pb = (await pace.boundingBox())!;
    const cb = (await chip.boundingBox())!;
    expect(pb.width).toBeGreaterThan(10);
    expect(pb.x + pb.width).toBeLessThanOrEqual(cb.x + cb.width);
    // 상단 바 밖으로 넘치지 않는다(긴 이름은 말줄임)
    const vw = page.viewportSize()!.width;
    const box = (await chip.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
  });

  test('좁은 창(800px)에서는 사이드바가 기본으로 접히고, 펴도 넓은 창 설정은 그대로다', async ({
    page,
    isMobile,
  }) => {
    test.skip(!!isMobile, '데스크톱 폭에서만');
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto('./#/goal');
    await expect(page.locator('.uma-shell')).toHaveClass(/uma-shell--collapsed/);
    await page.getByRole('button', { name: '사이드바 펴기' }).click();
    await expect(page.locator('.uma-shell')).not.toHaveClass(/uma-shell--collapsed/);
    // 좁은 창에서 편 것은 저장하지 않는다
    expect((await storedSettings(page))?.sidebarCollapsed ?? false).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.locator('.uma-shell')).not.toHaveClass(/uma-shell--collapsed/);
  });

  test('UI 갤러리: 개발 중 기능을 켜야 열리고, 상세 드로어를 ESC로 닫는다', async ({ page }) => {
    await page.goto('./#/ui-gallery');
    await expect(page.getByRole('heading', { level: 1, name: /UI 갤러리/ })).toHaveCount(0);
    await page.goto('./#/settings');
    await page.getByRole('switch', { name: '개발 중 기능' }).click();
    await expect.poll(async () => (await storedSettings(page))?.showPreview).toBe(true);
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
    await page.getByRole('dialog').getByRole('link', { name: '보관함' }).click();
    await expect(page).toHaveURL(/#\/screens$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
