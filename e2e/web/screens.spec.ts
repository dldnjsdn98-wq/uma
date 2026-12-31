import { expect, test, type Page } from '@playwright/test';
import { chooseFiles } from '../helpers.ts';

/** 브라우저 canvas로 만든 PNG(개인 스크린샷 대신 쓰는 합성 이미지) */
async function makePngs(page: Page, n: number) {
  const urls = await page.evaluate((count) => {
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
      const c = document.createElement('canvas');
      c.width = 540;
      c.height = 1170;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = `hsl(${i * 70}, 50%, 50%)`;
      ctx.fillRect(0, 0, c.width, c.height);
      out.push(c.toDataURL('image/png'));
    }
    return out;
  }, n);
  return urls.map((u, i) => ({
    name: `shot-${i}.png`,
    mimeType: 'image/png',
    buffer: Buffer.from(u.split(',')[1]!, 'base64'),
  }));
}

/** IndexedDB records에서 store 이름별 항목 수 */
const countRecords = (page: Page, stores: string[]) =>
  page.evaluate(
    (names) =>
      new Promise<Record<string, number>>((resolve, reject) => {
        const open = indexedDB.open('uma-gongbang');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('records');
          const out: Record<string, number> = {};
          for (const n of names) {
            const req = tx.objectStore('records').count(IDBKeyRange.bound([n], [n, []]));
            req.onsuccess = () => (out[n] = req.result);
          }
          tx.oncomplete = () => resolve(out);
          tx.onerror = () => reject(tx.error);
        };
      }),
    stores,
  );

const MEDIA = ['_media.info', '_media.blob', '_media.thumb'];

async function addViaPicker(page: Page, files: Awaited<ReturnType<typeof makePngs>>) {
  await chooseFiles(
    page,
    () => page.getByRole('button', { name: '사진 추가', exact: true }).first().click(),
    files,
  );
}

test.describe('스크린샷 보관함', () => {
  test('추가, 태그, 크게 보기, 삭제 후 사진이 남지 않는다', async ({ page }) => {
    await page.goto('./#/screens');
    await expect(page.getByRole('heading', { level: 1, name: '보관함' })).toBeVisible();
    await expect(page.getByText('보관한 사진이 없어요')).toBeVisible();

    await addViaPicker(page, await makePngs(page, 3));
    await expect(page.getByText('사진 3장을 추가했어요')).toBeVisible();
    await expect(page.getByTestId('screens-tile')).toHaveCount(3);
    expect(await countRecords(page, MEDIA)).toEqual({
      '_media.info': 3,
      '_media.blob': 3,
      '_media.thumb': 3,
    });

    // 상세: 태그 달기
    await page.getByTestId('screens-tile').first().getByRole('button').click();
    const drawer = page.getByRole('dialog').last();
    await drawer.getByLabel('태그').fill('인자');
    await drawer.getByLabel('태그').press('Enter');
    await expect(page.getByRole('group', { name: '태그' }).getByRole('button')).toHaveText(/인자/);

    // 크게 보기
    await drawer.getByRole('button', { name: '크게 보기' }).click();
    const box = page.getByRole('dialog', { name: /shot-/ });
    await expect(box.getByText(/1 \/ 3/)).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(box.getByText(/2 \/ 3/)).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape'); // 드로어도 닫는다

    // 여러 장 선택 후 삭제(확인)
    await page.getByRole('button', { name: '선택', exact: true }).click();
    await page.getByRole('button', { name: '모두 선택' }).click();
    await page.getByRole('button', { name: '삭제' }).first().click();
    await page
      .getByRole('dialog', { name: '3장을 삭제할까요?' })
      .getByRole('button', { name: '삭제' })
      .click();
    await expect(page.getByText('사진 3장을 삭제했어요')).toBeVisible();
    await expect(page.getByText('보관한 사진이 없어요')).toBeVisible();
    expect(await countRecords(page, [...MEDIA, 'screens.items'])).toEqual({
      '_media.info': 0,
      '_media.blob': 0,
      '_media.thumb': 0,
      'screens.items': 0,
    });
  });

  test('폭 360: 사진을 세 칸으로 채우고, 글자를 두 배로 키워도 넘치지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('./#/screens');
    await addViaPicker(page, await makePngs(page, 4));
    const tiles = page.getByTestId('screens-tile');
    await expect(tiles).toHaveCount(4);
    // 첫 줄에 세 장, 오른쪽 끝이 검색 칸과 맞는다
    const boxes = () =>
      tiles.evaluateAll((els) =>
        els.map((el) => {
          const r = el.querySelector('.uma-image-card__frame')!.getBoundingClientRect();
          return { top: Math.round(r.top), right: r.right };
        }),
      );
    await expect
      .poll(async () => new Set((await boxes()).slice(0, 3).map((b) => b.top)).size)
      .toBe(1);
    const [, , third, fourth] = await boxes();
    expect(fourth!.top).toBeGreaterThan(third!.top);
    const search = (await page.getByRole('searchbox').locator('..').boundingBox())!;
    expect(Math.abs(third!.right - (search.x + search.width))).toBeLessThanOrEqual(3);

    await page.evaluate(() => {
      const root = document.documentElement;
      const now = getComputedStyle(root);
      for (const k of ['xs', 'sm', 'md', 'lg', '2xl']) {
        const name = `--uma-text-${k}`;
        root.style.setProperty(name, `${parseFloat(now.getPropertyValue(name)) * 2}px`);
      }
    });
    const wide = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('main *, [role=dialog] *')]
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
          .map((el) => el.className || el.tagName),
      );
    expect(await wide()).toEqual([]);
    await page.getByRole('button', { name: '선택', exact: true }).click();
    await tiles.first().getByRole('button').click();
    await expect(page.getByText('1장 골랐어요')).toBeVisible();
    expect(await wide()).toEqual([]);
    await page.getByRole('button', { name: '완료', exact: true }).click();
    await tiles.first().getByRole('button').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await wide()).toEqual([]);
  });

  test('1000장 보관해도 보이는 칸만 그리고 스크롤이 된다', async ({ page }) => {
    await page.goto('./#/screens');
    await addViaPicker(page, await makePngs(page, 1));
    await expect(page.getByTestId('screens-tile')).toHaveCount(1);

    // 첫 레코드를 복제해 1000장으로 만든다(같은 사진을 가리킴)
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('uma-gongbang');
          open.onsuccess = () => {
            const tx = open.result.transaction('records', 'readwrite');
            const store = tx.objectStore('records');
            const range = IDBKeyRange.bound(['screens.items'], ['screens.items', []]);
            store.getAll(range).onsuccess = (e) => {
              const [base] = (e.target as IDBRequest<Record<string, unknown>[]>).result;
              for (let i = 1; i < 1000; i++) {
                const createdAt = new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString();
                store.put({ ...base, name: `seed-${i}`, createdAt }, [
                  'screens.items',
                  `s_seed_${String(i).padStart(4, '0')}`,
                ]);
              }
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          };
        }),
    );

    const t0 = Date.now();
    await page.reload();
    await expect(page.getByText('1000장')).toBeVisible();
    await expect(page.getByTestId('screens-tile').first()).toBeVisible();
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeLessThan(5000);

    const rendered = await page.getByTestId('screens-tile').count();
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(200);

    // 맨 아래로 스크롤하면 가장 오래된 사진이 그려진다
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByRole('button', { name: 'seed-1', exact: true })).toBeVisible();
    expect(await page.getByTestId('screens-tile').count()).toBeLessThan(200);

    // 검색은 즉시
    await page.getByRole('searchbox').fill('seed-999');
    await expect(page.getByTestId('screens-tile')).toHaveCount(1);
  });
});
