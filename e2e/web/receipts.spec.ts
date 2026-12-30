import { expect, test, type Page } from '@playwright/test';
import { chooseFiles } from '../helpers.ts';
import { receiptScreens } from '../../fixtures/vision/synth.mjs';
import { encodePng } from '../png.ts';

const fx = receiptScreens();
const photos = (page: Page) => page.getByRole('list', { name: '사진' }).getByRole('listitem');
const top = ((fx.header / (fx.header + fx.windowHeight + fx.footer)) * 100).toFixed(2);
const bottom = ((fx.footer / (fx.header + fx.windowHeight + fx.footer)) * 100).toFixed(2);

async function addShuffled(page: Page) {
  await chooseFiles(
    page,
    () => page.getByRole('button', { name: '사진 추가' }).first().click(),
    [2, 0, 1].map((i) => ({
      name: `scroll-${i}.png`,
      mimeType: 'image/png',
      buffer: encodePng(fx.screens[i]!),
    })),
  );
  await expect(photos(page)).toHaveCount(3);
}

/** 합치기가 끝날 때까지 기다린다. 실패도 끝난 것이라, 틀린 결과면 다음 확인에서 바로 실패한다 */
async function finished(page: Page) {
  const status = page.locator('.receipts-status');
  await expect(status.locator('.receipts-summary, .uma-field__error')).toBeVisible({
    timeout: 150_000,
  });
  return status;
}

async function cropAll(page: Page) {
  for (let i = 0; i < 3; i++) {
    await photos(page)
      .nth(i)
      .getByRole('button', { name: /^scroll-/ })
      .click();
    // 한 글자씩 쳐도("17." 같은 중간 값) 그대로 입력된다
    await page.getByLabel('위 (%)').fill('');
    await page.getByLabel('위 (%)').pressSequentially(top);
    await page.getByLabel('아래 (%)').fill(bottom);
  }
}

test('영수증: 순서 상관없이 합치고, 새로고침해도 작업과 결과가 남는다', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#/receipts');
  await expect(page.getByRole('heading', { level: 1, name: /스크롤한 사진을/ })).toBeVisible();
  await addShuffled(page);
  await cropAll(page);
  await page.getByRole('button', { name: '합치기', exact: true }).click();
  const status = await finished(page);
  await expect(status).toContainText('자동 순서: 2 → 3 → 1');
  await expect(status).toContainText('겹친 1,000px를 빼고');
  await expect(status).toContainText(`1080×${fx.expectedHeight}px`);
  await expect(page.getByRole('img', { name: '합친 영수증' })).toBeVisible();

  await page.reload();
  await expect(photos(page)).toHaveCount(3);
  await expect(page.locator('.receipts-status')).toContainText('자동 순서: 2 → 3 → 1');
  await expect(page.getByRole('img', { name: '합친 영수증' })).toBeVisible();
  await photos(page)
    .nth(1)
    .getByRole('button', { name: /^scroll-/ })
    .click();
  await expect(page.getByLabel('위 (%)')).toHaveValue(top);

  // 독립 작업: 인자 평가로 보내면 새 개체가 생기고 그 화면으로 간다(RCP-04)
  await page.getByRole('button', { name: '인자 평가로 보내기' }).click();
  await expect(page).toHaveURL(/#\/factors\/[^/]+$/);
  await expect(page.getByRole('textbox', { name: '개체 이름' })).toHaveValue(
    '영수증에서 가져온 개체',
  );
});

test('영수증: 수동 보정으로 이음매 겹침을 고쳐 다시 합친다', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#/receipts');
  await addShuffled(page);
  await cropAll(page);
  await page.getByRole('button', { name: '합치기', exact: true }).click();
  await expect(await finished(page)).toContainText('자동 순서');
  await page.getByRole('radio', { name: '수동 보정' }).click();
  // 자동 결과 순서로 다시 놓이고 이음매 칸에 찾은 값이 채워진다
  await expect(page.getByLabel('1–2 겹침 (px)')).toHaveValue('500');
  await page.getByLabel('2–3 겹침 (px)').fill('450');
  await page
    .getByRole('button', { name: '다시 합치기' })
    .or(page.getByRole('button', { name: '합치기', exact: true }))
    .click();
  const status = await finished(page);
  await expect(status).toContainText(`1080×${fx.expectedHeight + 50}px`);
  await expect(status).toContainText('수동 순서: 1 → 2 → 3');
});

test('보관함에서 영수증 합치기로 바로 가고, 빈 화면의 주요 버튼은 하나씩만 있다(#14·#24)', async ({
  page,
}) => {
  await page.goto('./#/screens');
  await expect(page.getByRole('button', { name: '사진 추가', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '영수증 합치기' }).click();
  await expect(page).toHaveURL(/#\/receipts$/);
  await expect(page.getByRole('heading', { level: 1, name: /스크롤한 사진을/ })).toBeVisible();
  // 빈 작업: 본문의 [사진 추가]만 있고, 아직 쓸 수 없는 순서 선택·[합치기]는 없다
  await expect(page.getByRole('button', { name: '사진 추가' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '합치기', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: '순서' })).toHaveCount(0);
});
