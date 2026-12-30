import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  chooseCompetition,
  chooseFiles,
  choosePace,
  openNewGoal,
  storedRecord,
} from '../helpers.ts';

/** 완성 주자 분석(RUN, T20): 1월 챔피언스 미팅 CLASSIC 선입, 스틸 인 러브로 전 과정 */

interface Stored {
  runners: {
    name: string;
    cardId: string | null;
    skillIds: string[];
    stats: Record<string, number | null>;
    review: string[];
  }[];
}
const saved = async (page: Page) =>
  (await storedRecord<Stored>(page, 'runners.state'))?.runners ?? [];
const editor = (page: Page) => page.getByTestId('runner-editor');
const checks = (page: Page) => page.getByTestId('runner-checks').getByRole('listitem');
/** 접어 둔 점검 항목을 편다 */
const unfold = (page: Page, group: '아직 모르는 것' | '갖춘 것') =>
  page.getByTestId('runner-checks').getByRole('button', { name: group }).click();
const headline = (page: Page) => page.getByRole('heading', { level: 1 });

async function pasteSkills(page: Page, text: string) {
  const box = editor(page).getByLabel('스킬 이름(줄마다 하나)');
  if (!(await box.isVisible())) await page.getByRole('button', { name: '글자로 넣기' }).click();
  await box.fill(text);
  // 알림은 한 번에 셋까지만 보이고 넘치면 자리가 날 때 뒤늦게 뜬다. 앞서 넣을 때의 같은 문구가
  // 사라진 뒤에 넣어야, 아래에서 기다리는 것이 이번에 넣은 결과의 알림이다
  const pasted = page.getByText(/^스킬 \d+개를 넣었어요$/);
  await expect(pasted).toHaveCount(0);
  await editor(page).getByRole('button', { name: '넣기', exact: true }).click();
  await expect(box).toHaveValue('');
  await expect(pasted).toBeVisible();
}

async function openWithGoal(page: Page, runner?: string) {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await chooseCompetition(dialog, 'cm40');
  await choosePace(dialog, '선입');
  if (runner) {
    await dialog.getByTestId('runner-picker').getByRole('combobox').fill(runner);
    await page.getByRole('listbox').getByRole('option').first().click();
  }
  await dialog.getByRole('button', { name: '이 목표로 정하기' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: '주자 점검' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^아직 점검할/ })).toBeVisible();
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
 * 색 모드를 바꾸고 화면의 움직임이 멎을 때까지 기다린다. 문서의 color-scheme은 바로 바뀌지만
 * 전환(transition)이 걸린 요소는 몇 프레임 동안 이전 색이나 중간색으로 남고, 막 뜬 알림은
 * 애니메이션으로 나타나는 동안 반투명하다. 끝이 없는 애니메이션(불러오는 중 표시)은 기다리지 않는다.
 * '동작 줄이기'는 켜지 않는다: 모든 요소에 짧은 전환이 걸려 글자색까지 늦게 바뀐다.
 *
 * 떠 있는 알림은 마우스를 올린 것처럼 붙잡아 둔다. 알림은 셋까지만 보이고 나머지는 줄을 서므로, 하나가
 * 닫히면 다음 것이 재는 도중에 떠오른다. 붙잡으면 새로 뜨지 않고, 멈춘 알림의 대비도 함께 잰다
 */
async function settle(page: Page, colorScheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme });
  // waitForFunction은 async 함수가 돌려준 Promise를 참으로 보고 바로 끝나서 쓰지 않는다
  await page.evaluate(async (want) => {
    const moving = () =>
      document
        .getAnimations()
        .some(
          (a) => a.playState !== 'finished' && a.effect?.getComputedTiming().endTime !== Infinity,
        );
    do {
      // 방금 닫힌 자리에 뜰 알림이 그려질 때까지 두 프레임을 준다
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (const toast of document.querySelectorAll('.uma-toast'))
        toast.dispatchEvent(new MouseEvent('mouseenter'));
    } while (getComputedStyle(document.documentElement).colorScheme !== want || moving());
  }, colorScheme);
}

/** 라이트와 다크 모두 axe 위반이 없다 */
async function expectAccessible(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await settle(page, colorScheme);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.flatMap((v) =>
        v.nodes.map(
          (n) => `${colorScheme} ${v.id} ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`,
        ),
      ),
    ).toEqual([]);
  }
  // 붙잡은 알림을 놓는다
  await page.evaluate(() => {
    for (const toast of document.querySelectorAll('.uma-toast'))
      toast.dispatchEvent(new MouseEvent('mouseleave'));
  });
}

test('목표가 없으면 목표를 정하게 안내한다', async ({ page }) => {
  await page.goto('./#/runners');
  await page.locator('#main').getByRole('button', { name: '목표 정하기' }).click();
  await expect(page).toHaveURL(/#\/goal$/);
});

test('충동이 없으면 발동 조건이 맨 위에 나오고, 넣으면 충족이 된다 @phone', async ({ page }) => {
  await openWithGoal(page);
  await addStill(page);
  await pasteSkills(page, '천부적인 재능');
  await fillNumbers(page, { 스피드: '1600', 스태미나: '1000', 파워: '1200', 근성: '800' });
  await page.getByRole('button', { name: '닫기' }).last().click();

  await expect(headline(page)).toContainText(/^\d가지가 부족하고/);
  await expect(checks(page).first()).toContainText('고유와 진화 발동');
  await expect(checks(page).first()).toContainText('충동 없음');
  await expect(checks(page).first()).toHaveAttribute('data-status', 'fail');
  await expect(page.getByTestId('runner-next').getByRole('listitem').first()).toContainText('충동');

  // 빠진 스킬을 덱의 챙길 스킬에 담는다
  await page.getByRole('button', { name: /^덱에서 카드 찾기 \d+개$/ }).click();
  await expect(page.getByText(/^챙길 스킬에 \d+개를 담았어요$/)).toBeVisible();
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
  await unfold(page, '갖춘 것');
  await expect(checks(page).filter({ hasText: '고유와 진화 발동' })).toHaveAttribute(
    'data-status',
    'pass',
  );
  await expect.poll(async () => (await saved(page))[0]?.skillIds).toContain('203781');

  await page.reload();
  await unfold(page, '갖춘 것');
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
  await page.getByRole('tab', { name: '비교' }).click();
  const row = page.getByRole('row', { name: /스피드/ });
  await expect(row).toContainText('1,500');
  await expect(row).toContainText('1,700');
  await expectAccessible(page);

  await page.getByRole('tab', { name: '점검' }).click();
  await page.getByRole('button', { name: '지우기' }).click();
  await expect.poll(async () => (await saved(page)).length).toBe(1);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect
    .poll(async () => (await saved(page)).map((r) => r.name))
    .toEqual(['주자 1500', '주자 1700']);
});

test('사진이 고른 우마무스메와 다르면 고른 뒤에 넣고, 읽은 값은 확인한 뒤에 결과에 들어간다 @phone', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openWithGoal(page);
  await addStill(page);
  await fillNumbers(page, { 근성: '800' });
  const before = (await saved(page))[0]!;
  // 점검 항목이 서랍을 여닫는 동안에도 펴져 있다
  await page.getByRole('button', { name: '닫기' }).last().click();
  await unfold(page, '아직 모르는 것');
  await page.getByRole('button', { name: '고치기' }).click();
  const pick = () =>
    chooseFiles(
      page,
      () => editor(page).getByRole('button', { name: '사진에서 읽기' }).click(),
      'fixtures/capture/tablet/tablet_runner_skill_top.jpg',
    );
  const offer = page.getByTestId('runner-card-offer');
  const speed = editor(page).getByLabel('스피드', { exact: true });

  // 고르지 않고 닫으면 아무것도 바뀌지 않는다
  await pick();
  await expect(offer).toContainText('사진의 우마무스메: [Regina dei fiori] 젠틸돈나', {
    timeout: 60_000,
  });
  await expect(speed).toHaveValue('');
  await expectAccessible(page);
  await page.getByRole('button', { name: '닫기' }).last().click();
  await page.getByRole('button', { name: '고치기' }).click();
  await expect(offer).toBeHidden();
  expect((await saved(page))[0]).toEqual(before);

  // [값만 넣기]: 카드는 그대로
  await pick();
  await offer.getByRole('button', { name: '값만 넣기' }).click({ timeout: 60_000 });
  await expect(speed).toHaveValue('1796');
  await expect(offer).toBeHidden();
  expect((await saved(page))[0]).toMatchObject({ cardId: before.cardId, stats: { guts: 800 } });

  // [바꾸기]: 카드와 값을 함께
  await pick();
  await offer
    .getByRole('button', { name: '[Regina dei fiori] 젠틸돈나 바꾸기' })
    .click({ timeout: 60_000 });
  await expect.poll(async () => (await saved(page))[0]?.cardId).toBe('111601');
  await expect(offer).toBeHidden();
  // 한글 이름, 등급 기호가 붙은 이름, 영문 이름
  for (const name of ['한줄기 질풍', '마일 코너◎', 'Road to Glory'])
    await expect(editor(page).getByRole('button', { name: `${name} 빼기` })).toBeVisible();
  // 본체 고유는 이름이 같은 계승 스킬과 겹치지 않는다
  await expect(editor(page).getByRole('button', { name: '열화의 세례 빼기' })).toHaveCount(1);

  // 확인 전: 스탯을 아직 쓰지 않는다
  const stamina = checks(page).filter({ hasText: '온존' });
  await expect(stamina).toContainText('스탯 미입력');
  await expect(page.getByTestId('runner-next')).toContainText('습득 스킬을 넣으면');
  await expectAccessible(page);
  await page.getByRole('button', { name: '모두 확인' }).click();
  await expect(stamina).not.toContainText('미입력');
  await expect(page.getByRole('button', { name: '모두 확인' })).toBeHidden();
});

test('두 명의 사진이 섞이면 넣지 않고, 카드를 안 고른 주자는 사진의 우마무스메를 물어 넣는다', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openWithGoal(page);
  await page.getByRole('button', { name: '주자 추가' }).first().click();
  const pick = (files: string[]) =>
    chooseFiles(
      page,
      () => editor(page).getByRole('button', { name: '사진에서 읽기' }).click(),
      files,
    );
  await pick([
    'fixtures/capture/tablet/tablet_factor_top.jpg',
    'fixtures/capture/fold/fold_factor_01.jpg',
  ]);
  await expect(editor(page).getByText(/^서로 다른 주자의 사진이 섞여/)).toBeVisible({
    timeout: 60_000,
  });
  await expect(editor(page).getByLabel('스피드', { exact: true })).toHaveValue('');

  await pick(['fixtures/capture/fold/fold_factor_01.jpg']);
  await expect(editor(page).getByLabel('스피드', { exact: true })).toHaveValue('1408', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: '[Universe-Naut] 네오 유니버스 넣기' }).click();
  await expect(editor(page).getByText(/^네오 유니버스 \[Universe-Naut\]$/)).toBeVisible();

  // 묻는 동안 사진의 우마무스메를 직접 골라도 값이 들어간다
  await editor(page).getByRole('combobox', { name: '우마무스메 검색' }).fill('스틸 인 러브');
  await page.getByRole('option', { name: /스틸 인 러브/ }).click();
  await pick(['fixtures/capture/tablet/tablet_factor_top.jpg']);
  await expect(page.getByTestId('runner-card-offer')).toBeVisible({ timeout: 60_000 });
  await expect(editor(page).getByLabel('스피드', { exact: true })).toHaveValue('1408');
  await editor(page).getByRole('combobox', { name: '우마무스메 검색' }).fill('젠틸돈나');
  await page.getByRole('option', { name: /젠틸돈나/ }).click();
  await expect(editor(page).getByLabel('스피드', { exact: true })).toHaveValue('1796');
});

test('모두 확인한 주자에 다른 주자의 사진을 읽으면 새 주자로 넣거나 덮어쓴다 @phone', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openWithGoal(page);
  await page.getByRole('button', { name: '주자 추가' }).first().click();
  const pick = (file: string) =>
    chooseFiles(
      page,
      () => editor(page).getByRole('button', { name: '사진에서 읽기' }).click(),
      `fixtures/capture/${file}`,
    );
  const speed = editor(page).getByLabel('스피드', { exact: true });
  const other = page.getByTestId('runner-other');
  await pick('tablet/tablet_runner_skill_top.jpg');
  await expect(speed).toHaveValue('1796', { timeout: 60_000 });
  await page.getByRole('button', { name: '모두 확인' }).click();
  await expect.poll(async () => (await saved(page))[0]?.review).toEqual([]);
  const first = (await saved(page))[0]!;

  // 같은 주자의 다음 사진은 묻지 않고 이어 붙인다
  await pick('tablet/tablet_runner_skill_bottom.jpg');
  await expect
    .poll(async () => (await saved(page))[0]!.skillIds.length, { timeout: 60_000 })
    .toBeGreaterThan(first.skillIds.length);
  await expect(other).toBeHidden();
  await page.getByRole('button', { name: '모두 확인' }).click();
  await expect.poll(async () => (await saved(page))[0]?.review).toEqual([]);
  const both = (await saved(page))[0]!;
  expect(both.stats).toEqual(first.stats);

  // 다른 주자: 새 주자로 넣으면 앞의 주자는 그대로다
  await pick('fold/fold_factor_01.jpg');
  await expect(other).toContainText('스피드 1796 → 1408', { timeout: 60_000 });
  await expectAccessible(page);
  await other.getByRole('button', { name: '새 주자로 추가' }).click();
  await expect(speed).toHaveValue('1408');
  await expect(other).toBeHidden();
  const [old, made] = await saved(page);
  expect(old).toEqual(both);
  expect(made).toMatchObject({ cardId: null, stats: { speed: 1408, stamina: 861 }, skillIds: [] });
  // 우마무스메는 이어서 제안한다
  await page.getByRole('button', { name: '[Universe-Naut] 네오 유니버스 넣기' }).click();
  await expect.poll(async () => (await saved(page))[1]?.cardId).toBe('110501');

  // 덮어쓰면 앞의 값이 남지 않고, 되돌릴 수 있다
  await page.getByRole('button', { name: '모두 확인' }).click();
  await expect.poll(async () => (await saved(page))[1]?.review).toEqual([]);
  const before = (await saved(page))[1]!;
  await pick('tablet/tablet_factor_top.jpg');
  await other.getByRole('button', { name: '이 주자에 덮어쓰기' }).click({ timeout: 60_000 });
  await expect(speed).toHaveValue('1796');
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(async () => (await saved(page))[1]).toEqual(before);
});

test('목표의 주자와 다른 주자는 각질 공통 공략으로 핵심을 고르고, 비교표에 기준을 적는다 @phone', async ({
  page,
}) => {
  await openWithGoal(page, '스틸 인 러브');
  const basis = page.getByTestId('runner-basis');
  const next = page.getByTestId('runner-next');
  // 목표의 주자를 그대로 넣으면 목표의 공략을 쓴다
  await page.getByRole('button', { name: '주자 추가' }).first().click();
  await pasteSkills(page, '천부적인 재능');
  await page.getByRole('button', { name: '닫기' }).last().click();
  await expect(next).toContainText('충동');
  await expect(basis).toBeHidden();

  await page.getByRole('button', { name: '주자 추가' }).first().click();
  await editor(page).getByRole('combobox', { name: '우마무스메 검색' }).fill('스페셜 드리머');
  // 저절로 채운 이름은 우마무스메를 따라 바뀐다
  const name = editor(page).getByLabel('이름', { exact: true });
  await expect(name).toHaveValue('스틸 인 러브');
  await page.getByRole('option', { name: /스페셜 드리머/ }).click();
  await expect(name).toHaveValue('스페셜 위크');
  await pasteSkills(page, '천부적인 재능');
  await page.getByRole('button', { name: '닫기' }).last().click();
  await expect(basis).toContainText('핵심 기준: 선입 공통 공략');
  await page.getByRole('button', { name: /^나머지 보기/ }).click();
  await expect(next).toContainText('스칼렛 릴리의 고양');
  await expect(next).not.toContainText('충동');
  await expectAccessible(page);

  await page.getByRole('tab', { name: '비교' }).click();
  const row = page.getByRole('row', { name: /핵심 기준/ });
  await expect(row).toContainText('목표의 공략');
  await expect(row).toContainText('선입 공통 공략');
  await expectAccessible(page);
});

test('공략을 목표로 설정해도 목표 주자만 배우는 스킬은 다른 주자의 필수가 아니다 @phone', async ({
  page,
}) => {
  await page.goto('./#/guides');
  await page
    .getByRole('button', { name: /스틸 인 러브/ })
    .first()
    .click();
  await page.getByRole('button', { name: '이 공략으로 정하기', exact: true }).click();
  await expect
    .poll(
      async () =>
        (
          await storedRecord<{ goals: { adjustments: { required: string[] } }[] }>(
            page,
            'goal.state',
          )
        )?.goals.at(-1)?.adjustments.required,
    )
    .toContain('203781');
  await page.goto('./#/runners');
  const next = page.getByTestId('runner-next');
  const add = async (name: string) => {
    await page.getByRole('button', { name: '주자 추가' }).first().click();
    if (name) {
      await editor(page).getByRole('combobox', { name: '우마무스메 검색' }).fill(name);
      await page.getByRole('option', { name: new RegExp(name.replace(/\W/g, '.')) }).click();
    }
    await pasteSkills(page, '집중력');
    await page.getByRole('button', { name: '닫기' }).last().click();
  };
  await add('');
  await expect(next).toContainText('충동');
  await add('스타라이트 비트');
  await expect(checks(page).filter({ hasText: '필수 스킬' })).toContainText('0/2');
  await expect(next).toContainText('천부적인 재능');
  await expect(next).not.toContainText('충동');
  // 덱으로 넘기는 스킬도 같다
  await page.getByRole('button', { name: /^덱에서 카드 찾기 \d+개$/ }).click();
  await expect(page).toHaveURL(/#\/deck$/);
  const wanted = async () =>
    (await storedRecord<{ required: string[] }>(page, 'deck.state'))?.required;
  await expect.poll(wanted).toContain('203831');
  expect(await wanted()).not.toContain('203781');
});
