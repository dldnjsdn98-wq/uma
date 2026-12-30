import { expect, type FileChooser, type Locator, type Page } from '@playwright/test';

/** 여러 e2e가 함께 쓰는 화면 조작과 저장소 읽기. 화면마다 다른 확인은 각 spec에 둔다. */

type Files = Parameters<FileChooser['setFiles']>[0];

/** open을 누르면 뜨는 파일 선택 창에 files를 넣는다 */
export async function chooseFiles(page: Page, open: () => Promise<void>, files: Files) {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles(files);
}

/** 파일 저장 창 대신 다운로드로 받게 한다(Playwright가 저장 창을 다룰 수 없음). 화면을 열기 전에 부른다 */
export async function disableSavePicker(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined });
  });
}

/** save를 누르면 받아지는 파일의 내용 */
export async function downloadedBytes(page: Page, save: () => Promise<void>): Promise<Buffer> {
  const downloading = page.waitForEvent('download');
  await save();
  const chunks: Buffer[] = [];
  for await (const c of await (await downloading).createReadStream()) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

/** IndexedDB에 저장된 단일 기록(id 없는 store)을 읽는다. 저장이 끝나기 전에 새로고침하지 않으려고 쓴다 */
export const storedRecord = <T = Record<string, unknown>>(page: Page, store: string) =>
  page.evaluate(
    (name) =>
      new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('records').objectStore('records').get([name, '']);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        };
      }),
    store,
  ) as Promise<T | undefined>;

/** 목표 화면에서 새 목표 창을 연다. 창은 대회, 각질, 우마무스메를 한 번에 하나씩 묻는다 */
export async function openNewGoal(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: '새 목표' }).first().click();
  return page.getByRole('dialog', { name: '새 목표' });
}

/** 1단계: 지난 대회까지 있는 목록에서 고른다 */
export async function chooseCompetition(dialog: Locator, competitionId: string) {
  await dialog.getByRole('button', { name: '지난 대회까지 모두 보기' }).click();
  await dialog.getByLabel('대회').selectOption(competitionId);
  await dialog.getByRole('button', { name: '이 대회로 정하기' }).click();
}

/** 2단계: 각질을 고르고(안 주면 처음 값 그대로) 우마무스메를 묻는 단계로 간다 */
export async function choosePace(dialog: Locator, pace?: string) {
  if (pace)
    await dialog
      .getByRole('radiogroup', { name: '각질' })
      .getByRole('radio', { name: pace, exact: true })
      .click();
  await dialog
    .getByRole('button', { name: /^(대도주|도주|선행|선입|추입)(으로|로) 정하기$/ })
    .click();
  await expect(dialog.getByTestId('runner-picker')).toBeVisible();
}

/**
 * 목표 화면에서 대회 목표를 새로 만들고 저장이 끝날 때까지 기다린다. 상단 칩은 저장보다 먼저 바뀌므로,
 * 칩만 보고 새로고침하면 목표가 사라질 수 있다(#275). 대화상자는 저장이 끝나야 닫힌다.
 */
export async function saveNewGoal(page: Page, competitionId: string, name?: string) {
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, competitionId);
  await choosePace(dialog);
  if (name) {
    await dialog.getByRole('button', { name: '이름과 가치 기준' }).click();
    await dialog.getByLabel('이름').fill(name);
  }
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  if (name) await expect(page.getByTestId('goal-chip')).toContainText(name);
  await expect(dialog).toBeHidden();
}

/** 열려 있는 새 개체 편집기(#/factors/new)에 텍스트로 인자(별 2개씩)를 넣고 저장한다 */
export async function saveIndividual(page: Page, name: string, factors: readonly string[]) {
  await page.getByRole('textbox', { name: '개체 이름' }).fill(name);
  await page.getByRole('button', { name: '텍스트로 추가' }).click();
  await page
    .getByRole('textbox', { name: '텍스트로 추가' })
    .fill(factors.map((f) => `${f} 2`).join('\n'));
  await page.getByRole('button', { name: '추가', exact: true }).click();
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page).toHaveURL(/#\/factors\/f/);
}

/**
 * 화면 공유 대신 합성 그림(캔버스, 720×1280)을 준다. 실제 게임 화면은 쓰지 않는다.
 * 'load' = 페이지를 열 때마다(열기 전에 부른다), 'now' = 이미 열린 페이지에
 */
export async function shareCanvas(page: Page, run: 'load' | 'now' = 'load') {
  const install = () => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement('canvas');
      [c.width, c.height] = [720, 1280];
      const ctx = c.getContext('2d')!;
      let n = 0;
      const draw = () => {
        const g = ctx.createLinearGradient(0, 0, 0, c.height);
        g.addColorStop(0, '#7cc4f5');
        g.addColorStop(1, '#8fd36a');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#fff';
        ctx.fillRect(60, 900, 600, 240);
        ctx.fillRect(80 + (n++ % 20) * 10, 420, 200, 200);
      };
      draw();
      setInterval(draw, 200);
      const stream = c.captureStream(5);
      Object.defineProperty(stream.getVideoTracks()[0]!, 'label', { value: '게임 창' });
      return stream;
    };
  };
  if (run === 'load') await page.addInitScript(install);
  else await page.evaluate(install);
}

/** 보관함에 있는 사진 레코드 */
export const savedScreens = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ source: string; name: string; width: number; height: number }[]>(
        (resolve, reject) => {
          const open = indexedDB.open('uma-gongbang');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const req = open.result
              .transaction('records')
              .objectStore('records')
              .getAll(IDBKeyRange.bound(['screens.items'], ['screens.items', []]));
            req.onsuccess = () => resolve(req.result.map((r) => ('value' in r ? r.value : r)));
            req.onerror = () => reject(req.error);
          };
        },
      ),
  );
