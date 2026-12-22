import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

/**
 * T18 성능 측정: 시작 시간, 탭 전환, 대용량 보유 데이터. 측정값은 테스트 annotation(perf)으로 남기고,
 * 기준은 CI 기계 편차를 감안해 넉넉하게 잡은 회귀 경보선이다(목표치가 아님).
 */
const DATA = fileURLToPath(new URL('../../packages/data/generated/', import.meta.url));
const items = (f: string) =>
  (
    JSON.parse(readFileSync(DATA + f, 'utf8')) as {
      items: { id: string; rarity: number; dates: { krDate: string | null } }[];
    }
  ).items;

const record = (name: string, ms: number) => {
  test.info().annotations.push({ type: 'perf', description: `${name}: ${Math.round(ms)}ms` });
};

/** 해시 이동 → 새 화면 제목이 보일 때까지 */
async function timeRoute(page: Page, route: string, heading: string | RegExp) {
  const t0 = Date.now();
  await page.evaluate((r) => (location.hash = `#/${r}`), route);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  return Date.now() - t0;
}

test('시작 시간: 첫 화면 제목까지', async ({ page }) => {
  const t0 = Date.now();
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const ms = Date.now() - t0;
  const nav = await page.evaluate(() => {
    const e = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return { dcl: e.domContentLoadedEventEnd, load: e.loadEventEnd };
  });
  record('첫 화면(제목 표시)', ms);
  record('DOMContentLoaded', nav.dcl);
  expect(ms).toBeLessThan(5_000);
});

test('탭 전환: 각 기능 화면 첫 진입과 재진입', async ({ page }) => {
  await page.goto('./#/settings');
  await expect(page.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();
  const tabs: [string, string | RegExp][] = [
    ['goal', '목표'],
    ['collection/cards', '보유'],
    ['deck', '인자작 덱'],
    ['skills', '스킬'],
    ['planner', '가계도'],
    ['factors', /인자 평가/],
    ['skill-budget', '스킬 구입'],
    ['future', /미래시/],
    ['screens', '보관함'],
  ];
  let worst = 0;
  for (const [route, h] of tabs) {
    const first = await timeRoute(page, route, h);
    record(`첫 진입 ${route}`, first);
    worst = Math.max(worst, first);
  }
  for (const [route, h] of tabs) {
    const again = await timeRoute(page, route, h);
    record(`재진입 ${route}`, again);
    expect(again).toBeLessThan(1_500);
  }
  expect(worst).toBeLessThan(5_000);
});

test('대용량 보유: 출시 카드 전부 보유 → 보유·덱 화면', async ({ page }) => {
  const released = (x: { dates: { krDate: string | null } }) => !!x.dates.krDate;
  const cards = items('cards.json')
    .filter(released)
    .map((x) => x.id);
  const supports = items('supports.json')
    .filter((x) => released(x) && x.rarity === 3)
    .map((x) => x.id);
  await page.goto('./#/import/json');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'JSON 가져오기' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'owned.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ kind: 'owned-from-screenshots', cards, supports })),
  });
  const t0 = Date.now();
  await page.getByRole('button', { name: '반영', exact: true }).click();
  await expect(page.getByText(/\d+종 반영됨/)).toBeVisible();
  record(`보유 반영(${cards.length + supports.length}종)`, Date.now() - t0);

  const col = await timeRoute(page, 'collection/supports', '보유');
  await expect(page.getByTestId('support-grid').getByRole('button').first()).toBeVisible();
  record('보유 서포트 화면', col);

  // 인자작 덱: 목표(11월 챔미)와 보유 SSR 전부로 추천
  await page.evaluate(() => (location.hash = '#/goal'));
  await page.getByRole('button', { name: '새 목표' }).first().click();
  const goal = page.getByRole('dialog', { name: '새 목표' });
  await goal.getByLabel('대회').selectOption('cm39');
  await goal.getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('goal-chip')).toBeVisible();
  const t1 = Date.now();
  await page.evaluate(() => (location.hash = '#/deck'));
  await expect(page.getByLabel(/^추천 덱 6장/)).toBeVisible({ timeout: 30_000 });
  const deck = Date.now() - t1;
  record('인자작 덱 추천(보유 전부)', deck);
  expect(deck).toBeLessThan(15_000);
});
