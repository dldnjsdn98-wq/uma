import { expect, test, type Page } from '@playwright/test';
import { runFullFlow } from '../flow.ts';
import {
  chooseCompetition,
  chooseFiles,
  choosePace,
  disableSavePicker,
  downloadedBytes,
  openNewGoal,
} from '../helpers.ts';
import { measureLines } from '../line-breaks.ts';

/**
 * 폰에서 낱말 가운데("스태/미나")나 수와 단위("12월/13일") 사이에서 줄이 바뀌지 않고, 가로로 넘치지 않는다(T30).
 * 값을 채운 앱에서 화면을 한 번씩 열어 폭 390과 360을 잰다. 접힌 곳과 창은 아래의 몇 경우만 펴서 잰다. 새 화면을 만들면 ROUTES에 더한다.
 */
const ROUTES = [
  'home',
  'goal',
  'collection/cards',
  'collection/supports',
  'import',
  'import/photo',
  'import/json',
  'import/live',
  'deck/factor',
  'deck/main',
  'deck/compare',
  'skills',
  'skills/factors',
  'planner',
  'factors',
  'factors/new',
  'skill-budget',
  'stamina',
  'future',
  'future/events',
  'future/income',
  'screens',
  'receipts',
  'guides',
  'guides/scenario',
  'runners',
  'settings',
];
const WIDTHS = [390, 360];

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/** 앱에 보유·목표·덱·가계도·개체를 채운다 */
async function fill(page: Page) {
  await disableSavePicker(page);
  await runFullFlow(page, {
    go: async (route) => void (await page.goto(`./#${route}`)),
    chooseFile: (open, file) => chooseFiles(page, open, file),
    saveFile: (save) => downloadedBytes(page, save),
    reload: async () => void (await page.reload()),
  });
}

/**
 * 빈 쪽에서 연 화면이 자료를 다 그릴 때까지 기다린다: 불러오는 자리가 없고 글이 0.3초 동안 그대로다. 15초 안에 안 되면 떨어진다.
 * `waitForFunction`은 async 함수를 한 번만 부르고 끝나므로 쓰지 않는다
 */
async function settled(page: Page) {
  const read = () =>
    page.evaluate(() => {
      const main = document.querySelector('main');
      return {
        loading: !!main?.querySelector(
          '.uma-skeleton, .uma-progress--indeterminate, [aria-busy="true"]',
        ),
        text: main?.innerText.trim() ?? '',
      };
    });
  await expect(async () => {
    const first = await read();
    expect(first.loading).toBe(false);
    expect(first.text).not.toBe('');
    await page.waitForTimeout(300);
    expect(await read()).toEqual(first);
  }).toPass({ timeout: 15_000 });
}

/** 지금 화면을 폭마다 재서 찾은 것을 `화면 폭: 글`로 준다 */
async function check(page: Page, name: string): Promise<string[]> {
  const found: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    // 표는 폭이 바뀐 뒤 스스로 재서 넘치면 스크롤 상자로 바꾼다(ResizeObserver와 다시 그리기)
    await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
    const { broken, split, over } = await page.evaluate(measureLines);
    for (const text of [...broken, ...split, ...over]) found.push(`${name} ${width}: ${text}`);
  }
  return found;
}

test('모든 화면: 폭 360·390에서 낱말과 수·단위가 갈라지지 않고 넘치지 않는다', async ({ page }) => {
  test.setTimeout(150_000);
  await fill(page);
  const found: string[] = [];
  for (const route of ROUTES) {
    // 주소의 # 뒤만 바뀌면 앞 화면이 잠깐 남으므로 처음부터 연다
    await page.goto('about:blank');
    await page.goto(`./#/${route}`);
    await settled(page);
    found.push(...(await check(page, route)));
    if (route === 'deck/factor') {
      for (const name of [/^따로 챙길 스킬/, /^추가 후보/])
        await page.getByRole('main').getByRole('button', { name }).click();
      for (const name of ['따로 챙길 스킬', '추가 후보'])
        await expect(page.getByRole('list', { name })).toBeVisible();
      found.push(...(await check(page, `${route} 펼침`)));
    }
  }
  expect(found).toEqual([]);
});

test('새 목표 창의 세 단계(대회, 각질, 우마무스메)도 같다', async ({ page }) => {
  await page.goto('./#/goal');
  const dialog = await openNewGoal(page);
  await expect(dialog).toBeVisible();
  const found = await check(page, '새 목표 1');
  await chooseCompetition(dialog, 'cm40');
  found.push(...(await check(page, '새 목표 2')));
  await choosePace(dialog);
  found.push(...(await check(page, '새 목표 3')));
  expect(found).toEqual([]);
});

test('일정 상세 창도 같다', async ({ page }) => {
  await page.goto('./#/future/events');
  await settled(page);
  await page.locator('.uma-table tbody tr').first().click();
  await expect(page.getByRole('dialog').getByRole('definition').first()).toBeVisible();
  expect(await check(page, '일정 상세')).toEqual([]);
});

test('자료가 늦게 와도 다 그린 뒤에 잰다', async ({ page }) => {
  await page.route('**/data/**', async (r) => {
    await new Promise((done) => setTimeout(done, 1500));
    await r.continue();
  });
  await page.goto('./#/future/events');
  await settled(page);
  expect(await page.locator('.uma-table tbody tr').count()).toBeGreaterThan(10);
});

test('줄바꿈을 재는 도구가 갈라진 곳과 넘친 곳을 찾고, 끊을 수밖에 없는 것은 넘긴다', async ({
  page,
}) => {
  const measure = async (html: string) => {
    await page.setContent(
      `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;font:20px/1.5 sans-serif">${html}`,
    );
    return page.evaluate(measureLines);
  };
  const narrow = (style: string, text: string) => `<p style="width:90px;${style}">${text}</p>`;

  expect((await measure(narrow('word-break:break-all', '<b>필요한</b>'))).broken).toEqual([]);
  expect((await measure(narrow('', '모자란 스태미나'))).broken[0]).toMatch(/스?태?미?\/.*"$/);
  expect(await measure(narrow('word-break:keep-all', '모자란 근성'))).toEqual({
    broken: [],
    split: [],
    over: [],
  });
  expect((await measure(narrow('word-break:keep-all', '내년 12월 13일'))).split).toEqual([
    'p "내년 12월 /13일"',
  ]);
  expect((await measure(narrow('width:110px', '12-24~12-27'))).split).toEqual(['p "12-24~12-/27"']);
  // 칸보다 긴 낱말 하나는 끊을 수밖에 없다
  const long = '아그네스타키온아그네스디지털';
  expect(
    (await measure(narrow('width:150px;word-break:keep-all;overflow-wrap:break-word', long)))
      .broken,
  ).toEqual([]);
  expect((await measure(narrow('white-space:nowrap', '모자란 스태미나와 근성'))).over).toHaveLength(
    1,
  );
});
