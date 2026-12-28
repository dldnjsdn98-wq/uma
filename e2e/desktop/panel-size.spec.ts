import { expect, test } from '@playwright/test';
import { launchApp } from './app.ts';

/**
 * 버블 패널·오버레이의 폭과 기기의 큰 글자(T24): 안의 내용이 가로로 넘치거나 숫자끼리 겹치지 않는다.
 * 안드로이드 패널도 같은 화면을 그린다. 큰 글자는 text-size-adjust로 흉내 낸 것이고 실제 기기가 아니다
 */

const LONG = '선두의 경치는 양보하지 않아!';
const marks = (o: object) => ({
  friendship: false,
  bond: 0,
  bondMore: false,
  bondUnknown: false,
  hint: true,
  ...o,
});
const row = (stat: string, gains: number[], failRate: number, fill: number, o: object) => ({
  stat,
  status: 'read',
  gains,
  skillPt: 12,
  failRate,
  fill,
  marks: marks(o),
});
const factors = (id: string) => ({
  id,
  heads: [
    { name: '스태미나', stars: 3, color: 'blue' },
    { name: '장거리', stars: 2, color: 'red' },
    { name: LONG, stars: 3, color: 'green' },
  ],
  whites: 12,
});

/** 자리가 가장 많이 드는 값 */
const SNAPSHOT = {
  v: 1,
  live: 'on',
  trouble: 'stalled',
  turn: {
    label: '클래식 12월 후반',
    stats: [1032, 845, 1120, 698, 1205],
    skillPt: 1320,
    mood: '절호조',
    energy: 64,
    turnsLeft: 1,
  },
  advice: [
    {
      kind: 'training',
      role: 'pick',
      icon: 'activity',
      title: '스피드 훈련',
      scope: '2개 안 눌러 봄',
      reason: '우정 훈련 2명, 목표에 모자란 스탯을 가장 많이 채워요',
      help: '이유',
    },
  ],
  compare: {
    most: ['speed'],
    rows: [
      row('speed', [112, 0, 145, 0, 0], 100, 157, { friendship: true }),
      row('stamina', [0, 64, 0, 123, 0], 12, 187, { bond: 3, bondMore: true }),
      row('power', [0, 121, 88, 0, 0], 8, 109, { friendship: null, bondUnknown: true }),
      { stat: 'guts', status: 'unseen' },
      row('wit', [118, 0, 0, 0, 199], 0, 117, { bond: 2, bondUnknown: true }),
    ],
  },
  event: null,
  hints: [{ name: LONG, lv: 3, important: true, uncertain: true }],
  remaining: [{ label: `[${LONG}] 시험용`, remaining: 2, total: 3, important: 1 }],
  deck: [
    {
      kind: 'support',
      label: '시험용 카드',
      skills: [{ name: LONG, lv: 3, acquired: true, important: true }],
    },
  ],
  result: {
    trainee: '시험용 육성마 [시험용 긴 의상 이름]',
    people: [factors('a'), factors('b')],
    dropped: 3,
    state: 'failed',
  },
  attribution: null,
};

/** 가로로 넘친 상자와 서로 겹친 글자 */
function broken(): string[] {
  const out: string[] = [];
  for (const e of document.querySelectorAll('.training-overlay, .training-overlay__body'))
    if (e.scrollWidth > e.clientWidth + 1)
      out.push(`${e.className} +${e.scrollWidth - e.clientWidth}`);
  const texts: { text: string; node: Node; r: DOMRect }[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent!.trim();
    const box = n.parentElement!;
    if (!text || box.closest('.uma-visually-hidden, [class*=tooltip], script, style')) continue;
    if (getComputedStyle(box).clipPath !== 'none') continue; // 화면 낭독기에만 남긴 제목
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1);
    for (const r of rects) texts.push({ text, node: n, r });
    if (box.closest('.training-row__main') && rects.length > 4)
      out.push(`"${text}" ${rects.length}줄`);
  }
  texts.forEach((a, i) => {
    for (const b of texts.slice(i + 1)) {
      if (a.node === b.node) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x > 1.5 && y > 5) out.push(`"${a.text}" × "${b.text}"`);
    }
  });
  return [...new Set(out)];
}

test('패널: 폭 200~600과 글자 100~150%에서 넘치거나 겹치지 않는다', async () => {
  const app = await launchApp();
  const win = await app.firstWindow();
  await win.waitForLoadState();
  const [panel] = await Promise.all([
    app.waitForEvent('window'),
    win.evaluate(() => window.umaDesktop!.overlay!.open('training', false)),
  ]);
  await expect(panel.locator('.training-overlay')).toBeVisible();
  // 창이 듣기 시작하기 전에 보낸 것은 사라지므로 보일 때까지 다시 보낸다
  await expect(async () => {
    await win.evaluate((data) => {
      const ch = new BroadcastChannel('uma-overlay:training');
      ch.postMessage({ t: 'data', data });
      ch.close();
    }, SNAPSHOT);
    await expect(panel.locator('.training-compare')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 15_000 });
  for (const name of ['남은 이벤트', '덱'])
    await panel
      .getByRole('region', { name, exact: true })
      .getByRole('button')
      .first()
      .evaluate((b) => (b as HTMLElement).click());
  await panel
    .getByRole('button', { name: '시험용 카드' })
    .evaluate((b) => (b as HTMLElement).click());

  const cdp = await panel.context().newCDPSession(panel);
  const found: Record<string, string[]> = {};
  for (const width of [200, 240, 280, 320, 480, 600])
    for (const zoom of [100, 130, 150]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height: 700,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await panel.evaluate(async (z) => {
        document.documentElement.style.setProperty(
          '-webkit-text-size-adjust',
          `${z}%`,
          'important',
        );
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, zoom);
      const got = await panel.evaluate(broken);
      if (got.length) found[`${width} ${zoom}%`] = got;
    }
  expect(found).toEqual({});
  await app.close();
});
