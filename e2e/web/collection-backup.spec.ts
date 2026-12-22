import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * T02 완료 기준 1·2: 보유·돌파 입력 → ZIP 내보내기 → 초기화 → 가져오기(같은 파일 두 번)하면 그대로 복원.
 */
test.describe('보유 관리·백업', () => {
  test.beforeEach(async ({ page }) => {
    // 파일 저장 창 대신 다운로드로 받게 한다(Playwright가 저장 창을 다룰 수 없음)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'showSaveFilePicker', { value: undefined });
    });
  });

  test('보유 화면에 [가져오기] 버튼이 있고 가져오기 화면으로 간다', async ({ page }) => {
    await page.goto('./#/collection/cards');
    const button = page.getByRole('button', { name: '가져오기' });
    await expect(button).toBeVisible();
    await button.click();
    await expect(page).toHaveURL(/#\/import/);
  });

  test('보유·돌파 → 내보내기 → 초기화 → 가져오기 두 번', async ({ page }) => {
    await page.goto('./#/collection/cards');
    await expect(page.getByRole('heading', { level: 1, name: '보유' })).toBeVisible();

    // 공백 무시 검색 + 의상 체크
    await page.getByRole('searchbox', { name: '이름, 의상, ID 검색' }).fill('스페셜위크');
    const grid = page.getByTestId('card-grid');
    const first = grid.getByRole('button').first();
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');

    // SSR 서포트 보유 + 3돌
    await page.getByRole('radio', { name: '서포트 카드' }).click();
    await expect(page).toHaveURL(/#\/collection\/supports$/);
    await page.getByTestId('support-grid').getByRole('button').first().click();
    const drawer = page.getByRole('dialog');
    await drawer.getByRole('radio', { name: '3', exact: true }).click();
    await expect(drawer.getByRole('switch', { name: '보유' })).toBeChecked();
    await expect(drawer.getByText('45')).toBeVisible(); // SSR 3돌 = Lv45

    // 내보내기
    await page.goto('./#/settings');
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: '내보내기' }).click();
    const download = await downloading;
    // 파일 이름(인자공방-백업-날짜.zip)은 단위 테스트가 본다. 헤드리스 Chromium은 한글 다운로드 이름을 'download'로 바꾼다
    // 테스트 결과 폴더 이름에 한글이 있으면 Chromium 파일 선택이 취소되므로 임시 폴더에 둔다
    const zipPath = join(mkdtempSync(join(tmpdir(), 'uma-e2e-')), 'backup.zip');
    await download.saveAs(zipPath);
    expect(readFileSync(zipPath).subarray(0, 2).toString()).toBe('PK');

    // 초기화(저장소 비우고 새로고침)
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('uma-gongbang');
          open.onsuccess = () => {
            const tx = open.result.transaction('records', 'readwrite');
            tx.objectStore('records').delete(['collection', '']);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
    );
    await page.goto('./#/collection/supports');
    await page.reload();
    await expect(page.getByText('1', { exact: true })).toHaveCount(0);

    // 가져오기: 같은 파일을 두 번 연속으로
    await page.goto('./#/settings');
    for (let i = 0; i < 2; i++) {
      const choosing = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: '가져오기' }).click();
      await (await choosing).setFiles(zipPath);
      const dialog = page.getByRole('dialog', { name: '백업으로 교체' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: '교체' }).click();
      await expect(page.getByRole('status').last()).toContainText('영역 복원됨');
      await expect(dialog).toHaveCount(0);
    }

    // 복원 확인
    await page.goto('./#/collection/supports');
    await page.getByTestId('support-grid').getByRole('button').first().click();
    await expect(page.getByRole('dialog').getByRole('switch', { name: '보유' })).toBeChecked();
    await expect(
      page.getByRole('dialog').getByRole('radio', { name: '3', exact: true }),
    ).toBeChecked();
    await page.getByRole('radio', { name: '육성 우마무스메' }).click();
    await page.getByRole('searchbox', { name: '이름, 의상, ID 검색' }).fill('ㅅㅍㅅㅇㅋ');
    await expect(page.getByTestId('card-grid').getByRole('button').first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('새로고침 뒤 보유 화면을 거치지 않고 #/deck로 바로 들어가도 로딩이 끝난다', async ({
    page,
  }) => {
    // 덱 화면은 목표가 있어야 보유 데이터를 기다린다
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const goal = page.getByRole('dialog', { name: '새 목표' });
    await goal.getByLabel('대회').selectOption('cm39');
    await goal.getByLabel('이름').fill('한신');
    await goal.getByRole('button', { name: '저장' }).click();
    await expect(page.getByTestId('goal-chip')).toContainText('한신');
    // 저장이 끝난 뒤 새로고침한다(저장 전에 새로고침하면 목표가 없어 덱이 "목표를 정하면" 화면이 된다)
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Promise<string | null>((resolve, reject) => {
              const open = indexedDB.open('uma-gongbang');
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const req = open.result
                  .transaction('records')
                  .objectStore('records')
                  .get(['goal.state', '']);
                req.onsuccess = () =>
                  resolve(
                    (req.result as { activeId?: string | null } | undefined)?.activeId ?? null,
                  );
                req.onerror = () => reject(req.error);
              };
            }),
        ),
      )
      .not.toBeNull();

    // 새로고침 후 첫 화면을 덱으로(보유 selector를 처음 읽는 곳이 ready)
    await page.goto('./#/deck');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '덱', exact: true })).toBeVisible();
    // 보유가 없어도 추천 결과(덱 그룹)가 나오면 로딩이 끝난 것
    await expect(page.getByRole('group', { name: /^추천 덱/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  });
});
