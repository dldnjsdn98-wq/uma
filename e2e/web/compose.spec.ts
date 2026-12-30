import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';

/** 화면의 짜임에 쓰는 부품(T30)의 크기. jsdom은 크기를 재지 못한다. 갤러리의 '화면의 짜임'에서 본다 */

const size = (l: Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { width: Math.round(r.width), height: Math.round(r.height) };
  });

for (const [width, card, small] of [
  [390, 96, 42],
  [360, 96, 42],
  // 아주 좁으면 비율을 지키며 줄어든다
  [250, 0, 0],
] as const)
  test.describe(`폭 ${width}`, () => {
    test.use({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });

    test('주요 버튼은 52, 카드 그림은 자르지 않은 3:4, 글은 넘치지 않는다', async ({ page }) => {
      await page.goto('./#/settings');
      await page.getByRole('switch', { name: '인식 진단' }).click();
      await page.goto('./#/ui-gallery');
      const section = page.locator('section', { has: page.locator('#g-compose') });
      await section.scrollIntoViewIfNeeded();

      const primary = section.getByRole('button', { name: '본육성 덱 짜기' });
      expect((await size(primary)).height).toBe(52);
      expect((await size(primary)).width).toBe((await size(section)).width);

      for (const [layout, expected] of [
        ['grid', card],
        ['row', small],
      ] as const) {
        const image = section.locator(`.uma-tray--${layout} img`).first();
        await image.scrollIntoViewIfNeeded();
        const got = await size(image);
        if (expected) expect(got.width).toBe(expected);
        expect(got.height / got.width).toBeCloseTo(4 / 3, 1);
        await expect(image).toHaveCSS('object-fit', 'fill');
        await expect(image).toHaveCSS('border-radius', '0px');
      }

      const { violations } = await new AxeBuilder({ page })
        .include('section:has(> #g-compose)')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
      const overflow = await section.evaluate(
        (el) =>
          [
            ...el.querySelectorAll(
              'h1, p, .uma-row__main, .uma-row__meta, .uma-tray__slot, .uma-step-rail__label, button',
            ),
          ].filter(
            (x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline',
          ).length,
      );
      expect(overflow).toBe(0);
    });
  });
