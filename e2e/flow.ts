import { expect, type Page } from '@playwright/test';
import { saveNewGoal } from './helpers.ts';
import { encodePng } from './png.ts';

/**
 * T18 전체 흐름: 보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장.
 * web·desktop e2e가 같은 단계를 돈다. 각 화면이 앞 단계의 결과(보유·목표)를 이어받는지만 보고,
 * 화면별 세부는 각 기능 e2e·단위 테스트가 맡는다.
 */
export interface FlowFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

export interface FlowEnv {
  /** 주소(해시 경로)로 옮긴다 */
  go: (route: string) => Promise<void>;
  /** open을 누르면 뜨는 파일 고르기에 file을 넣는다(웹: 파일 선택 창, 데스크톱: 네이티브 대화상자) */
  chooseFile: (open: () => Promise<void>, file: FlowFile) => Promise<void>;
  /** save를 누르면 저장되는 파일을 받아 그 내용을 돌려준다(웹: 다운로드, 데스크톱: 저장 대화상자) */
  saveFile: (save: () => Promise<void>) => Promise<Buffer>;
  /** 화면을 다시 불러온다 */
  reload: () => Promise<void>;
}

const OWNED = {
  kind: 'owned-from-screenshots',
  // 스페셜 위크·사일런스 스즈카·토카이 테이오·골드 쉽 등 한국 출시 의상
  cards: ['100101', '100201', '100301', '100501', '101301', '100601', '100701', '100801'],
  // SSR 서포트
  supports: ['30001', '30002', '30003', '30004', '30005', '30006', '30007', '30008', '30009'],
};

/** 1) 보유 등록(JSON) → 보유 화면에 반영 */
async function registerOwned(page: Page, env: FlowEnv) {
  await env.go('/import/json');
  await env.chooseFile(() => page.getByRole('button', { name: 'JSON 가져오기' }).click(), {
    name: 'owned.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(OWNED)),
  });
  await page.getByRole('button', { name: '반영', exact: true }).click();
  await expect(page.getByText(/\d+종을 반영했어요/)).toBeVisible();
  await env.go('/collection/cards');
  await expect(page.getByRole('heading', { level: 1, name: '보유' })).toBeVisible();
}

/** 2) 목표: 11월 챔미(한신 2200) 선행 */
async function makeGoal(page: Page, { go }: FlowEnv) {
  await go('/goal');
  await saveNewGoal(page, 'cm39', '한신');
}

/** 3) 인자작 덱: 목표로 6장 추천이 바로 나온다 */
async function checkDeck(page: Page, { go }: FlowEnv) {
  await go('/deck');
  await expect(page.getByRole('heading', { level: 1, name: /챙길 수 있어요/ })).toBeVisible();
  await expect(page.getByTestId('goal-chip')).toContainText('한신');
  const deck = page.getByLabel(/^추천 덱 6장/);
  await expect(deck).toBeVisible();
  await expect(deck.getByRole('button', { name: /스킬 \d+개|성능 보완/ })).toHaveCount(6);
}

/** 4) 가계도: 주자를 고르고 자동 설계 → 결과를 트리에 반영 */
async function designLineage(page: Page, { go }: FlowEnv) {
  await go('/planner');
  // 데스크톱은 실행 사이에 데이터가 남으므로 이미 주자가 있으면 그대로 쓴다
  await expect(page.getByRole('heading', { name: '가계도 트리' })).toBeVisible();
  const pickRunner = page.getByRole('button', { name: '주자 고르기' });
  if (await pickRunner.isVisible()) {
    await pickRunner.click();
    await page.getByRole('combobox', { name: '캐릭터 선택' }).fill('스페셜 위크');
    await page.getByRole('option').first().click();
    await page.keyboard.press('Escape');
  }
  // 정밀 개선은 수 분 걸리므로 빠른 추천만
  const advanced = page.getByRole('button', { name: '고급' });
  if ((await advanced.getAttribute('aria-expanded')) !== 'true') await advanced.click();
  await page.getByLabel('탐색', { exact: true }).selectOption({ label: '빠른 추천만' });
  const design = page.getByRole('button', { name: '자동 설계' });
  await expect(design).toBeEnabled();
  await design.click();
  await expect(page.getByText('빠르게 찾은 결과예요')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/최고 [\d,]+점/)).toBeVisible();
  await page.getByRole('button', { name: '트리에 표시' }).first().click();
  // 부모·조부모 6칸이 채워진다(채운 칸마다 [이동])
  await expect
    .poll(() => page.getByRole('button', { name: '이동', exact: true }).count())
    .toBeGreaterThanOrEqual(6);
}

/** 5) 인자 평가: 개체를 하나 만들고 텍스트로 인자를 넣으면 목표 점수가 붙는다 */
async function addIndividual(page: Page, { go }: FlowEnv) {
  await go('/factors');
  await page.getByRole('button', { name: '추가' }).first().click();
  await page.getByRole('button', { name: '텍스트로 추가' }).click();
  await page.getByRole('textbox').last().fill('스피드 3\n코너 회복○ 2');
  await page.getByRole('button', { name: '추가', exact: true }).last().click();
  await expect(page.getByText(/\d+종을 추가했어요/)).toBeVisible();
  // 목표(한신 2200)에 맞춘 목표 점수가 바로 붙는다
  await expect(page.getByRole('progressbar', { name: '목표 스킬' })).toBeVisible();
  await page.getByLabel('개체 이름').fill('E2E 개체');
  await page.getByRole('button', { name: '모두 맞아요, 저장' }).click();
  // 앞에서 저장한 알림이 아직 떠 있으면 같은 글이 둘이다: 나중에 뜬 것을 본다
  await expect(page.getByText('저장했어요', { exact: true }).last()).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '전체 목록 확인' })).toBeChecked();
  await page.getByRole('button', { name: '목록' }).click();
  await expect(page.getByText('E2E 개체', { exact: true }).first()).toBeVisible();
}

/** 6) 스킬 구입: 보유 Pt와 후보 → 추천 구입 목록 */
async function planPurchase(page: Page, { go }: FlowEnv) {
  await go('/skill-budget');
  // 보유 Pt는 쉼표 표기 입력칸(text), 스킬 추가는 추천 목록 아래 검색 칸(UI 점검 #26·스킬 추가 위치)
  await page.getByRole('textbox', { name: '보유 Pt' }).fill('1,200');
  await page.getByRole('combobox', { name: '추가할 스킬' }).fill('코너 회복○');
  await page.getByRole('option', { name: '코너 회복○', exact: true }).click();
  // 목표(균형 규칙: 회복)로 고른 추천 구입 목록
  const picks = page.getByRole('table', { name: '추천 구입 목록' });
  await expect(picks.getByRole('cell', { name: '코너 회복○' })).toBeVisible();
  await expect(picks.getByRole('cell', { name: '균형: 회복' })).toBeVisible();
  // 제목이 무엇을 사는지, 그 아래 줄이 남는 Pt를 말한다
  await expect(
    page.getByRole('heading', { level: 1, name: '1,200 Pt로 스킬 1개를 사면 돼요' }),
  ).toBeVisible();
  await expect(page.getByText(/^[\d,]+\sPt를 쓰고 [\d,]+\sPt가 남아요$/)).toBeVisible();
}

export async function runFullFlow(page: Page, env: FlowEnv): Promise<void> {
  await registerOwned(page, env);
  await makeGoal(page, env);
  await checkDeck(page, env);
  await designLineage(page, env);
  await addIndividual(page, env);
  await planPurchase(page, env);
}

/** 앱 저장소(IndexedDB)의 모든 기록을 지운다. 연결이 열려 있어도 되도록 DB를 지우지 않고 store를 비운다. */
async function clearAppData(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const names = [...db.objectStoreNames];
          const tx = db.transaction(names, 'readwrite');
          for (const n of names) tx.objectStore(n).clear();
          tx.oncomplete = () => (db.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

/**
 * 새 ZIP 백업 왕복(T18 6단계): runFullFlow가 만든 상태를 내보내고, 저장소를 비운 뒤 가져와
 * 보유·목표·가계도·인자 개체·구입장이 그대로 돌아오는지 본다.
 */
export async function backupRoundTrip(page: Page, env: FlowEnv): Promise<void> {
  const { go } = env;
  // 사진(media)도 ZIP에 들어가는지 보려고 보관함에 한 장 넣는다
  await go('/screens');
  await expect(page.getByRole('heading', { level: 1, name: '보관함' })).toBeVisible();
  const data = new Uint8ClampedArray(64 * 64 * 4).fill(200);
  await env.chooseFile(
    () => page.getByRole('button', { name: '사진 추가', exact: true }).first().click(),
    {
      name: 'flow-shot.png',
      mimeType: 'image/png',
      buffer: encodePng({ width: 64, height: 64, data }),
    },
  );
  await expect(page.getByText(/사진 1장을 추가했어요/)).toBeVisible();
  const shots = await page.getByTestId('screens-tile').count();
  expect(shots).toBeGreaterThan(0);

  await go('/settings');
  const zip = await env.saveFile(() => page.getByRole('button', { name: '내보내기' }).click());
  expect(zip.subarray(0, 2).toString()).toBe('PK');
  await expect(page.getByRole('status').last()).toContainText(/담았어요/);

  await clearAppData(page);
  await env.reload();
  await go('/factors');
  await expect(page.getByText('E2E 개체', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('goal-chip').filter({ hasText: '한신' })).toHaveCount(0);

  await go('/settings');
  await env.chooseFile(() => page.getByRole('button', { name: '가져오기' }).click(), {
    name: 'backup.zip',
    mimeType: 'application/zip',
    buffer: zip,
  });
  const confirm = page.getByRole('dialog', { name: '이 백업을 가져올까요?' });
  await confirm.getByRole('button', { name: '백업으로 바꾸기' }).click();
  await expect(page.getByRole('status').last()).toContainText('가지를 가져왔어요');

  await expect(page.getByTestId('goal-chip')).toContainText('한신');
  await go('/factors');
  await expect(page.getByText('E2E 개체', { exact: true }).first()).toBeVisible();
  await go('/skill-budget');
  await expect(
    page.getByRole('table', { name: '추천 구입 목록' }).getByRole('cell', { name: '코너 회복○' }),
  ).toBeVisible();
  await go('/planner');
  await expect
    .poll(() => page.getByRole('button', { name: '이동', exact: true }).count())
    .toBeGreaterThanOrEqual(6);
  await go('/screens');
  await expect(page.getByTestId('screens-tile')).toHaveCount(shots);
  await expect(page.getByTestId('screens-tile').locator('img').first()).toBeVisible();
  // 보유 통계: 육성 8종, SSR 9장(OWNED)
  await go('/collection/cards');
  await expect(page.getByRole('main')).toContainText(/육성.*8\/\s*\d+/s);
  await expect(page.getByRole('main')).toContainText(/SSR\s*9\/\s*\d+/);
}
