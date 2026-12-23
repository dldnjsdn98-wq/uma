import { expect, test, type ElectronApplication } from '@playwright/test';
import { saveIndividual } from '../helpers.ts';
import { launchApp } from './app.ts';

/** 육성 도우미는 웹판에 없어 육성 기록에서 잇는 흐름은 데스크톱에서만 본다. 직접 고르는 흐름은 web/factor-origin.spec */

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await launchApp();
});

test.afterAll(async () => {
  await app?.close();
});

test('육성 기록을 인자 평가에 연결하면 개체 화면에 출처와 겹침이 나오고, 다시 연결할 때는 묻는다(FAC-12)', async () => {
  test.setTimeout(90_000);
  const win = await app.firstWindow();
  // 셸이 '/'를 첫 화면으로 바꾼 뒤에 옮긴다(electron.spec과 같은 이유)
  await win.waitForFunction(() => location.hash.length > 2);
  const go = (route: string) => win.evaluate((r) => (location.hash = `#${r}`), route);

  await go('/factors/new');
  await saveIndividual(win, '조부모 후보', ['템포 업']);
  await go('/factors/new');
  await expect(win.getByRole('textbox', { name: '개체 이름' })).toHaveValue('새 개체');
  await saveIndividual(win, '부모 후보', ['뒷심', '속박', '템포 업', '아오하루 점화・속']);
  const individual = new URL(win.url()).hash.slice(1);

  // 육성 기록: 덱을 직접 적고 부모 칸에 개체를 연결한다
  await go('/training');
  await win.getByRole('button', { name: '직접 시작' }).click();
  const deck = win.getByRole('dialog', { name: '육성 시작' });
  await deck.getByLabel('시나리오').selectOption('aoharu');
  await deck.getByRole('button', { name: /^육성마: / }).click();
  await deck.getByRole('combobox', { name: '고르기' }).fill('스페셜 위크 스페셜 드리머');
  await deck.getByRole('listbox').getByRole('option').first().click();
  await deck.getByRole('button', { name: /^서포트 1번: / }).click();
  await deck.getByRole('combobox', { name: '고르기' }).fill('메지로 도베르 푹신');
  await deck.getByRole('listbox').getByRole('option').first().click();
  await deck.getByRole('button', { name: /^부모 1번: / }).click();
  await deck.getByRole('combobox', { name: '고르기' }).fill('사일런스 스즈카');
  await deck.getByRole('listbox').getByRole('option').first().click();
  await deck.getByRole('button', { name: '시작', exact: true }).click();
  await expect(deck).toBeHidden();
  await win
    .getByRole('group', { name: '덱' })
    .getByRole('button', { name: /사일런스 스즈카/ })
    .click();
  const parent = win.getByRole('dialog');
  await parent.getByRole('combobox').selectOption({ label: '조부모 후보' });
  await parent.getByRole('button', { name: '연결', exact: true }).click();
  await win.keyboard.press('Escape');
  await expect(parent).toBeHidden();

  // 기록 탭에서 개체에 연결한다
  await win.getByRole('tab', { name: '기록' }).click();
  const link = win.getByRole('dialog', { name: '인자 평가에 연결' });
  const openLink = async () => {
    await win.getByRole('button', { name: '인자 평가에 연결' }).click();
    await expect(link).toContainText('서포트 1/6 · 부모 1/2');
    await link.getByRole('option', { name: /^부모 후보/ }).click();
    await link.getByRole('button', { name: '연결', exact: true }).click();
  };
  await openLink();
  await expect(link).toBeHidden();
  // 이미 키운 정보가 있으면 묻고, 바꾸겠다고 해야 바꾼다
  await openLink();
  await expect(link.getByRole('alert')).toContainText('이미 키운 정보가 있어요');
  await link.getByRole('button', { name: '바꾸기' }).click();
  await expect(link).toBeHidden();

  await go(individual);
  const origins = win.getByRole('group', { name: '출처' });
  for (const name of [/^편성/, /^육성마/, /^시나리오/, /^부모 계승/])
    await expect(origins.getByRole('button', { name })).toBeVisible();
  const row = win.getByRole('table', { name: '본육성과 겹침' }).getByRole('row');
  await expect(row.filter({ hasText: '템포 업' })).toContainText('조부모 후보(계승)');
});
