import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, storedRecord } from '../helpers.ts';

/** 완성 주자 분석(RUN, T20): 1월 챔피언스 미팅 CLASSIC 선입, 스틸 인 러브로 전 과정 */

interface Stored {
  runners: { name: string; skillIds: string[]; stats: Record<string, number | null> }[];
}
const saved = async (page: Page) =>
  (await storedRecord<Stored>(page, 'runners.state'))?.runners ?? [];
const editor = (page: Page) => page.getByTestId('runner-editor');
const checks = (page: Page) => page.getByTestId('runner-checks').getByRole('listitem');

async function pasteSkills(page: Page, text: string) {
  const box = editor(page).getByLabel('스킬 이름(줄마다 하나)');
  if (!(await box.isVisible())) await page.getByRole('button', { name: '글자로 넣기' }).click();
  await box.fill(text);
  await editor(page).getByRole('button', { name: '넣기', exact: true }).click();
}

async function openWithGoal(page: Page) {
  await page.goto('./#/goal');
  await page.getByRole('button', { name: '새 목표' }).first().click();
  const dialog = page.getByRole('dialog', { name: '새 목표' });
  await dialog.getByLabel('대회').selectOption('cm40');
  await dialog.getByRole('radiogroup', { name: '각질' }).getByText('선입').click();
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '주자 점검' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '주자 점검' })).toBeVisible();
}

async function addStill(page: Page) {
  await page.getByRole('button', { name: '주자 추가' }).first().click();
  await editor(page).getByRole('combobox', { name: '우마무스메 검색' }).fill('스틸 인 러브');
  await page.getByRole('option', { name: /스틸 인 러브/ }).click();
}

async function fillNumbers(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    const field = editor(page).getByLabel(label, { exact: true });
    await field.fill(value);
    await field.blur();
  }
}

/**
 * 색 모드를 바꾸고 화면의 색이 다 바뀔 때까지 기다린다. 문서의 color-scheme은 바로 바뀌지만
 * 전환(transition)이 걸린 요소는 몇 프레임 동안 이전 색이나 중간색으로 남는다.
 * '동작 줄이기'는 켜지 않는다: 모든 요소에 짧은 전환이 걸려 글자색까지 늦게 바뀐다
 */
async function switchColorScheme(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme });
  await page.waitForFunction(
    (want) =>
      getComputedStyle(document.documentElement).colorScheme === want &&
      !document.getAnimations().some((a) => a instanceof CSSTransition),
    colorScheme,
  );
}

/** 라이트와 다크 모두 axe 위반이 없다 */
async function expectAccessible(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await switchColorScheme(page, colorScheme);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.flatMap((v) =>
        v.nodes.map(
          (n) => `${colorScheme} ${v.id} ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`,
        ),
      ),
    ).toEqual([]);
  }
}

test('목표가 없으면 목표를 정하게 안내한다', async ({ page }) => {
  await page.goto('./#/runners');
  await page.getByRole('button', { name: '목표 열기' }).click();
  await expect(page).toHaveURL(/#\/goal$/);
});

test('충동이 없으면 발동 조건이 맨 위에 나오고, 넣으면 충족이 된다 @phone', async ({ page }) => {
  await openWithGoal(page);
  await addStill(page);
  await pasteSkills(page, '천부적인 재능');
  await fillNumbers(page, { 스피드: '1600', 스태미나: '1000', 파워: '1200', 근성: '800' });
  await page.getByRole('button', { name: '닫기' }).last().click();

  await expect(checks(page).first()).toContainText('고유와 진화 발동');
  await expect(checks(page).first()).toContainText('충동 없음');
  await expect(checks(page).first()).toHaveAttribute('data-status', 'fail');
  await expect(page.getByTestId('runner-next').getByRole('listitem').first()).toContainText('충동');

  // 빠진 스킬을 덱의 챙길 스킬에 담는다
  await page.getByRole('button', { name: /^덱에서 카드 찾기 \d+개$/ }).click();
  await expect(page.getByText(/^챙길 스킬에 \d+개 담음$/)).toBeVisible();
  await expect(page).toHaveURL(/#\/deck$/);
  await expect
    .poll(async () => (await storedRecord<{ required: string[] }>(page, 'deck.state'))?.required[0])
    .toBe('203781');
  await page.goto('./#/runners');
  await page.getByRole('button', { name: /^덱에서 카드 찾기/ }).click();
  await expect(page.getByText('이미 챙길 스킬에 담겨 있어요')).toBeVisible();
  await page.goto('./#/runners');

  await page.getByRole('button', { name: '고치기' }).click();
  await pasteSkills(page, '충동');
  await expectAccessible(page);
  await page.getByRole('button', { name: '닫기' }).last().click();
  await expect(checks(page).filter({ hasText: '고유와 진화 발동' })).toHaveAttribute(
    'data-status',
    'pass',
  );
  await expect.poll(async () => (await saved(page))[0]?.skillIds).toContain('203781');

  await page.reload();
  await expect(checks(page).filter({ hasText: '충동 있음' })).toBeVisible();
  await expectAccessible(page);
});

test('두 명을 나란히 비교하고, 지운 주자를 되돌린다 @phone', async ({ page }) => {
  await openWithGoal(page);
  for (const speed of ['1500', '1700']) {
    await addStill(page);
    await fillNumbers(page, { 이름: `주자 ${speed}`, 스피드: speed });
    await page.getByRole('button', { name: '닫기' }).last().click();
    await expect.poll(async () => (await saved(page)).at(-1)?.stats.speed).toBe(Number(speed));
  }
  await page.getByRole('radio', { name: '비교' }).click();
  const row = page.getByRole('row', { name: /스피드/ });
  await expect(row).toContainText('1,500');
  await expect(row).toContainText('1,700');
  await expectAccessible(page);

  await page.getByRole('radio', { name: '점검' }).click();
  await page.getByRole('button', { name: '지우기' }).click();
  await expect.poll(async () => (await saved(page)).length).toBe(1);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect
    .poll(async () => (await saved(page)).map((r) => r.name))
    .toEqual(['주자 1500', '주자 1700']);
});

/** 실기기 캡처(계승 탭)의 [스킬] 탭을 초록으로 칠한다. 스킬 탭의 실제 캡처가 없어 흐름만 본다 */
async function skillTabPhoto(page: Page): Promise<Buffer> {
  const file = readFileSync('fixtures/capture/fold/fold_factor_05.jpg').toString('base64');
  const png = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), {
      width: image.width,
      height: image.height,
    });
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    ctx.fillStyle = 'rgb(112, 192, 16)';
    ctx.fillRect(60, 1100, 300, 50);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }, file);
  return Buffer.from(png, 'base64');
}

test('사진에서 읽은 값은 확인한 뒤에 결과에 들어간다 @phone', async ({ page }) => {
  test.setTimeout(90_000);
  await openWithGoal(page);
  await addStill(page);
  const photo = await skillTabPhoto(page);
  await chooseFiles(
    page,
    () => editor(page).getByRole('button', { name: '사진에서 읽기' }).click(),
    { name: 'runner.png', mimeType: 'image/png', buffer: photo },
  );
  await expect(editor(page).getByLabel('스피드', { exact: true })).toHaveValue('1408', {
    timeout: 60_000,
  });
  await expect(editor(page).getByRole('button', { name: '단아한 발걸음 빼기' })).toBeVisible();
  // 확인 전: 스탯을 아직 쓰지 않는다
  const stamina = checks(page).filter({ hasText: '온존' });
  await expect(stamina).toContainText('스탯 미입력');
  await expect(page.getByTestId('runner-next')).toContainText('습득 스킬을 넣으면');
  await expectAccessible(page);

  await page.getByRole('button', { name: '모두 확인' }).click();
  await expect(stamina).not.toContainText('미입력');
  await expect(page.getByRole('button', { name: '모두 확인' })).toBeHidden();
});
