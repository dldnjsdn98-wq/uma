import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { saveNewGoal } from '../helpers.ts';

const title = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 });
const others = (page: Page) => page.getByRole('list', { name: '다른 할 일' });
const steps = (page: Page) => page.getByRole('list', { name: '준비 단계' }).getByRole('listitem');

/** 홈(T30): 문장 제목 하나와 큰 버튼 하나, 준비 단계, 나머지는 행 @phone */
test('처음 켜면 홈: 목표부터 정하라고 하고, 버튼이 새 목표를 연다 @phone', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveURL(/#\/home$/);
  await expect(title(page)).toHaveText(/나갈 대회나 레이스를\s먼저 정해요/);
  await expect(steps(page).first()).toHaveText('목표, 지금 할 차례');
  await expect(others(page).getByRole('link', { name: /^보유 등록하기/ })).toBeVisible();

  const events = page.getByRole('list', { name: '다가오는 일정' }).getByRole('link');
  await expect(events).not.toHaveCount(0);
  expect(await events.count()).toBeLessThanOrEqual(3);
  await page.getByRole('link', { name: '일정 모두 보기' }).click();
  await expect(page).toHaveURL(/#\/future\/events$/);

  await page.goto('./#/home');
  await page.getByRole('main').getByRole('button', { name: '목표 정하기' }).click();
  await expect(page.getByRole('dialog', { name: '새 목표' })).toBeVisible();
});

test('목표가 있으면 덱을 짤 차례라고 하고, 첫 화면에 제목과 버튼이 함께 보인다 @phone', async ({
  page,
}) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm43', '시험');
  await page.goto('./#/home');
  await expect(title(page)).toHaveText(/본육성 덱을 짤 차례예요/);
  await expect(steps(page).nth(0)).toHaveText('목표, 마침');
  await expect(steps(page).nth(1)).toHaveText('본육성 덱, 지금 할 차례');

  const action = page.getByRole('main').getByRole('button', { name: '본육성 덱 짜기' });
  await expect(title(page)).toBeInViewport({ ratio: 1 });
  await expect(action).toBeInViewport({ ratio: 1 });
  await action.click();
  await expect(page).toHaveURL(/#\/deck/);
});

test('홈의 두 덱 버튼이 맞는 탭을 열고, 뒤로 가면 홈이다 @phone', async ({ page }) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm43', '시험');
  await page.goto('./#/home');
  const button = (name: string) => page.getByRole('main').getByRole('button', { name });
  const tab = (name: string) => page.getByRole('tab', { name, selected: true });

  await button('본육성 덱 짜기').click();
  await expect(tab('본육성 덱')).toBeVisible();
  await page.getByPlaceholder('서포트 이름').first().fill('스페셜 위크');
  await page.keyboard.press('Enter');
  await expect(button('인자작 덱 고르기')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/home$/);

  // 본육성 탭을 보던 뒤에도 인자작 탭이 열린다
  await button('인자작 덱 고르기').click();
  await expect(tab('인자작 덱')).toBeVisible();
  // 탭을 옮기고 다른 화면을 다녀와도 처음 주소의 탭으로 되돌아가지 않는다
  await page.getByRole('tab', { name: '본육성 덱' }).click();
  await page.evaluate(() => (location.hash = '#/skills'));
  await expect(page.getByRole('tab', { name: '본육성 덱' })).toHaveCount(0);
  await page.goBack();
  await expect(tab('본육성 덱')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/home$/);
});

test('목표 대회가 끝났으면 다음 목표가 먼저이고, 끝난 목표의 덱은 권하지 않는다 @phone', async ({
  page,
}) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm39', '한신'); // 2026-11-19에 끝난 대회
  await page.goto('./#/home');
  await expect(title(page)).toHaveText(/11월 챔미가 끝났어요,\s다음 목표를 정해요/);
  await expect(page.getByRole('main').getByText('본육성 덱 짜기')).toHaveCount(0);
  await page.getByRole('main').getByRole('button', { name: '다음 목표 정하기' }).click();
  await expect(page.getByRole('dialog', { name: '새 목표' })).toBeVisible();
});

test('폭 360에서 글자를 두 배로 키워도 넘치지 않고 axe 위반이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm43');
  await page.goto('./#/home');
  await expect(title(page)).toBeVisible();
  await page.evaluate(() => {
    const root = document.documentElement;
    const now = getComputedStyle(root);
    for (const k of ['xs', 'sm', 'md', 'lg', 'sentence']) {
      const name = `--uma-text-${k}`;
      root.style.setProperty(name, `${parseFloat(now.getPropertyValue(name)) * 2}px`);
    }
  });
  const wide = await page
    .getByRole('main')
    .evaluate((main) =>
      [...main.querySelectorAll('h1, h2, p, button, .uma-row__main, .uma-row__meta')]
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth)
        .map((el) => el.textContent),
    );
  expect(wide).toEqual([]);
  const { violations } = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
});
