import { expect, test } from '@playwright/test';

test.describe('스킬 도감', () => {
  test('2,000개 넘는 목록을 가상 스크롤로 그리고, 판정·북마크·상세가 동작한다', async ({
    page,
  }) => {
    await page.goto('./#/skills');
    await expect(page.getByRole('heading', { level: 1, name: '스킬' })).toBeVisible();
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
    await page.getByRole('checkbox', { name: /북마크/ }).check();
    await page.getByRole('cell', { name: '시계(우) 방향◎', exact: true }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('효과');
    await expect(drawer).toContainText('회전 = 우회전');

    // 북마크는 새로고침해도 남는다
    await page.reload();
    await page.getByRole('button', { name: '북마크·필수' }).click();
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
});
