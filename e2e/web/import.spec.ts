import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const FIXTURE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/vision/collection-cards-6.png',
);

/**
 * 사진 대조 한 번을 기다리는 시간. 4코어에서 평소 66~80초, CPU가 바쁘면 93초쯤 걸렸다(2026-12-22 실측).
 * 병렬로 도는 검사 때문에 더 느려져도 실패하지 않게 두 배 넘게 잡는다
 */
const MATCH_TIMEOUT = 240_000;

test('가져오기 진입 화면: 세 가지 방법', async ({ page }) => {
  await page.goto('./#/import');
  await expect(page.getByRole('heading', { name: '가져오기' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '사진' })).toBeEnabled();
  await expect(page.getByRole('listitem').filter({ hasText: '게임 화면' })).toBeEnabled();
});

test('사진 대조: 후보를 찾고, 사진을 빼면 그 결과만 지운다', async ({ page }) => {
  test.setTimeout(MATCH_TIMEOUT + 60_000);
  await page.goto('./#/import/photo');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '사진 추가' }).click();
  await (await chooser).setFiles(FIXTURE);
  await expect(page.getByRole('option', { name: /collection-cards-6/ })).toBeVisible();
  await page.getByRole('button', { name: '대조', exact: true }).click();
  await expect(page.locator('.import-status')).toContainText('후보', { timeout: MATCH_TIMEOUT });
  // 배치한 6장은 모두 후보로 나온다. 가로로 넓은 사진은 게임 열 폭 기준으로 키워 대조해서(photoMatchPlan)
  // 같은 칸에 다른 의상이 낮은 일치로 따로 잡힐 수 있다(실기기 비교표 참고) → 6개 이상
  for (const id of ['100101', '100302', '101001', '102101', '100801', '101703'])
    await expect(page.locator(`.import-results img[src*="/${id}.webp"]`)).toHaveCount(1);
  const n = await page.getByRole('checkbox').count();
  expect(n).toBeGreaterThanOrEqual(6);
  // 기본은 선택 안 됨
  await expect(page.getByRole('button', { name: '반영' })).toBeDisabled();
  await page.getByRole('button', { name: '전체 선택' }).click();
  await expect(page.getByRole('button', { name: `${n}개 반영` })).toBeEnabled();
  await page.getByRole('button', { name: '사진 빼기 1' }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

test('두 번째 실행부터 템플릿(.bin)을 다시 받지 않는다(새로고침 포함)', async ({ page }) => {
  test.setTimeout(2 * MATCH_TIMEOUT + 60_000);
  const bins: string[] = [];
  page.on('request', (r) => r.url().endsWith('.bin') && bins.push(r.url()));
  const runOnce = async () => {
    await page.goto('./#/import/photo');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '사진 추가' }).click();
    await (await chooser).setFiles(FIXTURE);
    await page.getByRole('button', { name: '대조', exact: true }).click();
    await expect(page.locator('.import-status')).toContainText('후보', { timeout: MATCH_TIMEOUT });
  };
  await runOnce();
  expect(bins.filter((u) => u.includes('orb-cards'))).toHaveLength(1);
  await page.reload();
  await runOnce();
  expect(bins.filter((u) => u.includes('orb-cards'))).toHaveLength(1);
});

test('보유목록 JSON: 가져와 반영하고 같은 형식으로 내보낸다', async ({ page }) => {
  // 파일 저장 대화상자 대신 다운로드 경로로(collection-backup.spec과 같은 방식)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined });
  });
  await page.goto('./#/import/json');
  const json = JSON.stringify({
    kind: 'owned-from-screenshots',
    cards: ['100101', '100302'],
    supports: [],
  });
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'JSON 가져오기' }).click();
  await (
    await chooser
  ).setFiles({ name: 'owned.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.getByRole('button', { name: '반영', exact: true }).click();
  await expect(page.getByText('2종 반영됨')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON 내보내기' }).click();
  const file = await download;
  const chunks: Buffer[] = [];
  for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
  const out = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(out).toMatchObject({ kind: 'owned-from-screenshots' });
  expect(out.cards).toEqual(expect.arrayContaining(['100101', '100302']));
});
