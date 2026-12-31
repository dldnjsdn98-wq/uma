import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * T18 접근성: 모든 화면을 라이트·다크로 axe 검사(대비·레이블·역할), 키보드로 메뉴를 건너뛰고 이동.
 * 새 화면을 만들면 ROUTES에 더한다.
 */
const ROUTES = [
  'home',
  'goal',
  'collection/cards',
  'collection/supports',
  'import',
  'import/photo',
  'import/json',
  'import/live',
  'deck',
  'skills',
  'skills/factors',
  'planner',
  'factors',
  // training(육성 도우미)은 데스크톱·안드로이드 전용이라 웹판에 없다(UI/UX #24)
  'skill-budget',
  'future',
  'screens',
  'receipts',
  'guides',
  'guides/scenario',
  'runners',
  'settings',
];

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`접근성 검사(${colorScheme})`, () => {
    test.use({ colorScheme });
    test('모든 화면에 axe 위반이 없다 @phone', async ({ page }) => {
      test.setTimeout(120_000);
      const found: string[] = [];
      for (const route of ROUTES) {
        await page.goto(`./#/${route}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        const { violations } = await new AxeBuilder({ page }).analyze();
        for (const v of violations)
          found.push(
            `${route}: ${v.id} (${v.impact}) ${v.nodes
              .slice(0, 3)
              .map((n) => n.target.join(' '))
              .join(', ')}`,
          );
      }
      expect(found).toEqual([]);
    });
  });
}

test('키보드: 첫 Tab은 본문으로 건너뛰기, 메뉴 링크는 Enter로 연다', async ({ page }) => {
  await page.goto('./#/settings');
  await expect(page.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: '본문으로 건너뛰기' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await expect(page).toHaveURL(/#\/settings$/); // 해시 경로는 그대로

  // 메뉴 링크에 초점을 두고 Enter로 연다
  const goal = page.locator('.uma-shell-nav').getByRole('link', { name: '목표' });
  await goal.focus();
  await expect(goal).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/goal$/);
  await expect(page.getByRole('heading', { level: 1, name: '목표' })).toBeVisible();
});
