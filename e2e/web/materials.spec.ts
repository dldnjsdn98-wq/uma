import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** 새 테마(turf)의 재질: 유리·입체·아래 버튼 띠(T30). jsdom은 크기·흐림·미디어 조건을 흉내 내지 못한다 */

async function openGallery(page: Page) {
  await page.goto('./#/settings');
  await page.getByRole('switch', { name: '인식 진단' }).click();
  await page.goto('./#/ui-gallery?ui=turf');
  await expect(page.locator('html')).toHaveAttribute('data-ui-theme', 'turf');
}
const box = async (l: Locator) => (await l.boundingBox())!;
const glass = (page: Page) => page.locator('.uma-panel--glass').first();
const look = (l: Locator) =>
  l.evaluate((el) => {
    const s = getComputedStyle(el);
    return { filter: s.backdropFilter, alpha: Number(/([\d.]+)\)$/.exec(s.backgroundColor)?.[1]) };
  });

test.describe('유리', () => {
  test('흐림이 있으면 유리, 버블 창 표시나 "투명도 줄이기"면 불투명에 가까운 면', async ({
    page,
  }) => {
    await openGallery(page);
    const normal = await look(glass(page));
    expect(normal.filter).toContain('blur');
    expect(normal.alpha).toBeLessThan(0.9);

    await page.evaluate(() => document.documentElement.setAttribute('data-glass', 'solid'));
    expect(await look(glass(page))).toEqual({ filter: 'none', alpha: 0.96 });
    await page.evaluate(() => document.documentElement.removeAttribute('data-glass'));
    expect((await look(glass(page))).filter).toContain('blur');

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    expect(await look(glass(page))).toEqual({ filter: 'none', alpha: 0.96 });
  });
});

test.describe('입체 버튼', () => {
  /** 누르고 있는 동안 버튼 상자와 글자의 세로 자리 */
  async function press(page: Page) {
    const button = page.getByRole('button', { name: '이 덱으로 이어 가기' });
    await button.scrollIntoViewIfNeeded();
    const textTop = () =>
      button.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return r.getBoundingClientRect().top;
      });
    const before = { box: await box(button), text: await textTop() };
    await page.mouse.move(before.box.x + 40, before.box.y + 1);
    await page.mouse.down();
    const down = { box: await box(button), text: await textTop() };
    await page.mouse.up();
    return { before, down };
  }

  test('누르면 글자와 면은 턱만큼 내려가고, 버튼 상자는 그대로라 옆이 밀리지 않는다', async ({
    page,
  }) => {
    await openGallery(page);
    const { before, down } = await press(page);
    expect(before.box.height).toBeGreaterThanOrEqual(56);
    expect(down.box).toEqual(before.box);
    expect(down.text - before.text).toBeCloseTo(4, 0);
  });

  test('"동작 줄이기"면 움직이지 않는다', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGallery(page);
    const { before, down } = await press(page);
    expect(down.text).toBe(before.text);
  });
});

test.describe('아래 버튼 띠', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('폰: 있는 동안 하단 탭이 비키고, 페이지 끝의 내용과 알림을 가리지 않는다', async ({
    page,
  }) => {
    await openGallery(page);
    const tabs = page.locator('.uma-shell-tabs');
    await expect(tabs).toBeVisible();
    await page.getByRole('button', { name: '토스트', exact: true }).click();
    await page.getByRole('button', { name: '아래 버튼 띠' }).click();
    const bar = page.locator('.uma-action-bar');
    await expect(bar).toBeInViewport({ ratio: 1 });
    await expect(tabs).toBeHidden();
    const top = (await box(bar)).y;

    const alarm = await box(page.locator('.uma-toast').first());
    expect(alarm.y + alarm.height).toBeLessThanOrEqual(top);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = await box(page.locator('.g-section').last());
    expect(last.y + last.height).toBeLessThanOrEqual(top + 1);

    await bar.getByRole('button', { name: '이 덱으로 정하기' }).click();
    await expect(bar).toHaveCount(0);
    await expect(tabs).toBeVisible();
  });
});

for (const theme of ['light', 'dark'])
  test(`갤러리(turf, ${theme}): axe 위반이 없고 폭 360에서 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openGallery(page);
    await page.goto(`./#/ui-gallery?ui=turf&theme=${theme}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
