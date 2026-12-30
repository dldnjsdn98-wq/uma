import { expect, test, type Locator, type Page } from '@playwright/test';
import { saveNewGoal } from '../helpers.ts';

/**
 * 도움말 말풍선이 화면 밖이나 스크롤 칸에서 잘리지 않는지 폰 폭에서 모두 눌러 잰다(D65).
 * 화면마다 탭과 접힌 곳을 연다. 새 서랍이나 대화상자에 도움말을 넣으면 VIEWS에 더한다.
 */
interface View {
  route: string;
  /** 화면 제목(h1)의 앞부분. 뒤에 도움말 아이콘이 붙기도 한다 */
  title: string;
  /** 서랍·대화상자를 여는 것. 있으면 그 안만 본다 */
  trigger?: (main: Locator, page: Page) => Promise<Locator>;
}

const VIEWS: Record<string, View> = {
  목표: { route: 'goal', title: '목표' },
  '목표 > 새 목표': {
    route: 'goal',
    title: '목표',
    trigger: async (main) => main.getByRole('button', { name: '새 목표' }).first(),
  },
  '목표 > 수정': {
    route: 'goal',
    title: '목표',
    trigger: async (main) => main.getByRole('button', { name: '수정', exact: true }),
  },
  '목표 > 등급 이유': {
    route: 'goal',
    title: '목표',
    trigger: async (main) =>
      main.getByRole('table', { name: '핵심 스킬' }).locator('tbody tr').first(),
  },
  보유: { route: 'collection/supports', title: '보유' },
  '가져오기 > JSON': { route: 'import/json', title: '보유 목록 파일' },
  '가져오기 > 실시간': { route: 'import/live', title: '게임 화면에서 가져오기' },
  덱: { route: 'deck', title: '덱' },
  '스킬 > 상세': {
    route: 'skills',
    title: '스킬 도감',
    trigger: async (main) => main.locator('.uma-table .skills-name').first(),
  },
  가계도: { route: 'planner', title: '최종 주자를 정하면' },
  '인자 평가': { route: 'factors', title: '인자 평가' },
  '인자 평가 > 기준': {
    route: 'factors',
    title: '인자 평가',
    trigger: async (main) => {
      await main.getByRole('button', { name: '더보기' }).click();
      return main.getByRole('button', { name: '기준', exact: true });
    },
  },
  '재획득 비교': { route: 'factors/reroll', title: '재획득 비교' },
  '스킬 구입': { route: 'skill-budget', title: '구입 화면을 가져오면' },
  '스킬 구입 > 후보': {
    route: 'skill-budget',
    title: '구입 화면을 가져오면',
    trigger: async (main, page) => {
      await main.getByRole('textbox', { name: '보유 Pt' }).fill('1,200');
      await main.getByRole('combobox', { name: '추가할 스킬' }).fill('코너 회복○');
      await page.getByRole('option', { name: '코너 회복○', exact: true }).click();
      return main.getByRole('row').filter({ hasText: '코너 회복○' }).first();
    },
  },
  '온존 계산': { route: 'stamina', title: '온존 계산' },
  미래시: { route: 'future', title: '다음 픽업에서' },
  '미래시 > 픽업': {
    route: 'future',
    title: '다음 픽업에서',
    trigger: async (main) => main.getByTestId('future-banner-row').first(),
  },
  '미래시 > 계산 조건': {
    route: 'future',
    title: '다음 픽업에서',
    trigger: async (main) => main.getByTestId('future-open-state').getByRole('button'),
  },
  보관함: { route: 'screens', title: '보관함' },
  영수증: { route: 'receipts', title: '스크롤한 사진을' },
  설정: { route: 'settings', title: '설정' },
};

/** 읽는 중 표시가 모두 사라질 때까지 기다린다. 먼저 재면 늦게 뜨는 도움말을 놓친다 */
const settled = (root: Locator) =>
  expect(root.locator('.uma-skeleton:visible, [aria-busy="true"]:visible')).toHaveCount(0, {
    timeout: 20_000,
  });

async function openView(page: Page, { route, title, trigger }: View): Promise<Locator> {
  await page.goto(`./#/${route}`);
  const heading = page.getByRole('heading', { level: 1, name: new RegExp(`^${title}`) });
  await expect(heading).toBeVisible();
  const main = page.getByRole('main');
  await settled(main);
  if (!trigger) return main;
  await (await trigger(main, page)).click();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toBeVisible();
  await settled(dialog);
  return dialog;
}

/** 접힌 곳을 모두 편다. 편 곳 안에 또 접힌 곳이 있을 수 있다 */
async function expandAll(root: Locator) {
  const closed = root.locator(
    '.uma-collapsible__trigger[aria-expanded="false"]:visible, .uma-collapsible--row > button[aria-expanded="false"]:visible',
  );
  while (await closed.count()) await closed.first().click();
  await settled(root);
}

/** 말풍선에서 실제로 보이는 넓이의 비율. 화면 끝과, 넘친 부분을 숨기는 칸을 모두 반영한다 */
const visibleRatio = (tip: Locator) =>
  tip.evaluate(
    (el) =>
      new Promise<number>((resolve) => {
        const io = new IntersectionObserver(([entry]) => {
          io.disconnect();
          resolve(entry!.intersectionRatio);
        });
        io.observe(el);
      }),
  );

/** root의 도움말을 차례로 눌러 보이는 비율(%)을 ratios에 적는다. 탭을 바꿔도 그대로인 것은 한 번만 누른다 */
async function pressAll(root: Locator, where: string, ratios: Map<string, number>) {
  for (const icon of await root.locator('.uma-help:visible').all()) {
    const tip = icon.locator('xpath=following-sibling::*[@role="tooltip"]');
    const key = `${where}: ${(await tip.textContent())!.slice(0, 24)}`;
    if (ratios.has(key)) continue;
    await icon.click();
    await expect(tip, key).toBeVisible();
    ratios.set(key, Math.round((await visibleRatio(tip)) * 100));
    await icon.press('Escape');
    await expect(tip, key).toBeHidden();
  }
}

for (const width of [320, 390])
  test.describe(`폭 ${width}`, () => {
    test.use({
      viewport: { width, height: 740 },
      isMobile: true,
      hasTouch: true,
      actionTimeout: 10_000,
    });

    test('도움말 말풍선이 모두 화면 안에 보인다', async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto('./#/goal');
      await saveNewGoal(page, 'cm39', '한신');
      // 알림이 아래쪽 버튼을 가리지 않게 한다. 뒤로는 주소의 # 뒤만 바뀌어 이 스타일이 남는다
      await page.addStyleTag({ content: '.uma-toaster { display: none; }' });

      const ratios = new Map<string, number>();
      for (const [name, view] of Object.entries(VIEWS)) {
        const root = await openView(page, view);
        const tabs = await root.getByRole('tab').all();
        for (const tab of tabs.length ? tabs : [null]) {
          await tab?.click();
          await expandAll(root);
          await pressAll(root, name, ratios);
        }
        if (view.trigger) await page.keyboard.press('Escape');
      }

      // 화면이 바뀌어 아무것도 재지 않은 채 통과하는 일을 막는다. 도움말을 글자로 바꾸면 줄어들 수 있어 넉넉히 둔다
      expect(ratios.size).toBeGreaterThan(40);
      const cut = [...ratios].filter(([, r]) => r < 99).map(([key, r]) => `${key} (${r}% 보임)`);
      const description = `${ratios.size}개 중 ${cut.length}개`;
      test.info().annotations.push({ type: '잘린 도움말', description });
      expect(cut, `잘린 도움말 ${description}`).toEqual([]);
    });
  });

/** 제목 도움말을 열고 말풍선을 돌려준다 */
async function openHelp(page: Page, name: string, press: (icon: Locator) => Promise<void>) {
  const icon = page.getByRole('main').getByRole('button', { name, exact: true }).first();
  await press(icon);
  const tip = icon.locator('xpath=following-sibling::*[@role="tooltip"]');
  await expect(tip).toBeVisible();
  return tip;
}

test.describe('열어 둔 도움말(D75)', () => {
  test('Tab으로 떠나면 닫히고, 대상이 화면 밖으로 나가면 숨었다가 돌아오면 다시 보인다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 500 });
    await page.goto('./#/settings');
    const name = '한국 서버 일정 보정 도움말';
    const tip = await openHelp(page, name, (icon) => icon.click());
    await page.mouse.move(1, 1); // 올려 둔 것이 아니라 눌러 고정한 것
    await expect(tip).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(tip).toBeHidden();

    await openHelp(page, name, (icon) => icon.click());
    await page.mouse.move(1, 1);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(tip).toBeHidden();
    await tip.locator('xpath=..').scrollIntoViewIfNeeded();
    await expect(tip).toBeVisible();
  });

  test('문서의 마지막 초점 요소에서 Tab으로 나가도 닫힌다(D81)', async ({ page }) => {
    await page.goto('./#/settings');
    const tip = await openHelp(page, '한국 서버 일정 보정 도움말', (icon) => icon.click());
    await page.mouse.move(1, 1);
    // 확장 패널의 맨 아래 도움말처럼, 뒤에 초점 받을 것이 없게 한다
    await tip.locator('xpath=preceding-sibling::button').evaluate((icon) => {
      for (const el of document.querySelectorAll<HTMLElement>('a, button, input, select, textarea'))
        if (icon.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) el.tabIndex = -1;
    });
    await page.keyboard.press('Tab');
    await expect(tip).toBeHidden();
  });

  test('폰: 손가락으로 조금 스크롤해도 남고, 바깥을 누르면 닫힌다', async ({
    browser,
    baseURL,
  }) => {
    const viewport = { width: 390, height: 740 };
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, baseURL });
    const page = await context.newPage();
    await page.goto('./#/settings');
    const name = '한국 서버 일정 보정 도움말';
    const tip = await openHelp(page, name, (icon) => icon.tap());
    const before = await page.evaluate(() => window.scrollY);
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x: 380, y }],
      });
    await touch('touchStart', 400);
    for (const y of [380, 360, 340, 320]) await touch('touchMove', y);
    await touch('touchEnd');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
    await expect(tip).toBeVisible();
    await page.touchscreen.tap(380, 300);
    await expect(tip).toBeHidden();
    await context.close();
  });
});
