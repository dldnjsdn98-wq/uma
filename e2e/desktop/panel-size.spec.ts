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
      say: {
        title: '스피드 훈련이 좋아요',
        seen: '눌러 본 훈련 3개 중에서 골랐어요',
        more: '지능도 눌러 보세요',
      },
    },
    {
      kind: 'race',
      role: 'alt',
      icon: 'trophy',
      title: '레이스: 삿포로 주니어 스테이크스 외 3개',
      reason: '목표까지 팬 13,752명 모자라요. 잔디·마일 적성이 맞아요',
      help: '이유',
      say: { title: '삿포로 주니어 스테이크스 외 3개 레이스도 괜찮아요' },
    },
    {
      kind: 'buy-skills',
      icon: 'coins',
      title: `먼저 배우기: ${LONG}`,
      reason: '회복 스킬이에요. 타마모 크로스의 스태미나 보너스 +1 (1/3)',
      help: '이유',
      say: { title: '살 수 있는 스킬', value: '먼저 배우기' },
    },
  ],
  gains: [112, 0, 145, 0, 0],
  compare: {
    most: ['speed'],
    rows: [
      row('speed', [112, 0, 145, 0, 0], 100, 157, { friendship: true }),
      row('stamina', [0, 64, 0, 123, 0], 12, 187, { bond: 3, bondMore: true }),
      row('power', [0, 121, 88, 0, 0], 8, 109, { friendship: null, bondUnknown: true }),
      { stat: 'guts', status: 'unseen' },
      row('wit', [118, 0, 0, 0, 199], 0, 117, { bond: 2, bondUnknown: true }),
    ],
    special: { status: 'read', gains: [142, 118, 163, 108, 121], skillPt: 163, fill: 652 },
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
  deckOffer: { kind: 'linked', deck: 'factor' },
  pastOffer: { kind: 'used', entries: 12, purpose: 'factor' },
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

/** 오버레이 창을 열어 값을 보내고, 폭·높이·글자 크기를 바꾸는 손잡이를 준다 */
async function openPanel() {
  const app = await launchApp();
  const win = await app.firstWindow();
  await win.waitForLoadState();
  // 앱도 자기 내용을 패널에 보낸다. 앱이 느리면 시험이 보낸 것 뒤에 와서 덮으므로, 앱 창에서는 시험이 보내는 것만 나가게 한다
  await win.evaluate(() => {
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m: { test?: true }) {
      if (m.test) post.call(this, m);
    };
  });
  const [panel] = await Promise.all([
    app.waitForEvent('window'),
    win.evaluate(() => window.umaDesktop!.overlay!.open('training', false)),
  ]);
  await expect(panel.locator('.training-overlay')).toBeVisible();
  /** 창이 듣기 시작하기 전에 보낸 것은 사라지므로 보일 때까지 다시 보낸다 */
  const send = (snapshot: object, shown: string) =>
    expect(async () => {
      await win.evaluate((data) => {
        const ch = new BroadcastChannel('uma-overlay:training');
        ch.postMessage({ t: 'data', data, test: true });
        ch.close();
      }, snapshot);
      await expect(panel.locator(shown).first()).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 15_000 });
  const cdp = await panel.context().newCDPSession(panel);
  const resize = async (width: number, height: number, zoom = 100) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await panel.evaluate(async (z) => {
      document.documentElement.style.setProperty('-webkit-text-size-adjust', `${z}%`, 'important');
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, zoom);
  };
  return { app, panel, send, resize };
}

test('패널: 폭 200~600과 글자 100~150%에서 넘치거나 겹치지 않는다', async () => {
  const { app, panel, send, resize } = await openPanel();
  await send(SNAPSHOT, '.training-overlay__stats');
  for (const name of ['눌러 본 훈련 비교', '살 수 있는 스킬', '받은 힌트', '남은 이벤트', '덱'])
    await panel
      .getByRole('region', { name, exact: true })
      .getByRole('button')
      .first()
      .evaluate((b) => (b as HTMLElement).click());
  await panel
    .getByRole('button', { name: '시험용 카드' })
    .evaluate((b) => (b as HTMLElement).click());

  await expect(panel.locator('.training-compare')).toBeVisible();

  const found: Record<string, string[]> = {};
  for (const width of [200, 240, 280, 320, 480, 600])
    for (const zoom of [100, 130, 150]) {
      await resize(width, 700, zoom);
      const got = await panel.evaluate(broken);
      if (got.length) found[`${width} ${zoom}%`] = got;
    }
  expect(found).toEqual({});
  await app.close();
});

test('낮은 패널: 이벤트가 뜨면 추천 선택지가 스크롤 없이 보인다', async () => {
  const { app, panel, send, resize } = await openPanel();
  await resize(310, 136);
  await send(SNAPSHOT, '.training-overlay__stats');
  const body = panel.locator('.training-overlay__body');
  await body.evaluate((e) => (e.scrollTop = 300));
  const label = '오늘은 푹 쉬면서 다음 레이스를 준비한다';
  await send(
    {
      ...SNAPSHOT,
      cover: 'event',
      event: {
        title: '새해 첫 참배 — 트레이너와의 약속',
        choices: [
          {
            label,
            effects: ['체력 +30'],
            important: false,
            advice: '체력이 낮아 쉬는 쪽이 나아요',
          },
          { label: '아침까지 레이스 영상을 본다', effects: ['지능 +15'], important: false },
        ],
      },
    },
    '.training-choice',
  );
  // 패널 창의 높이 150·200에서 위 14는 손잡이다(PanelWindow.kt)
  for (const width of [200, 310, 354])
    for (const height of [136, 186]) {
      await resize(width, height);
      const box = (await panel.getByText(label).boundingBox())!;
      expect(box.y, `${width}x${height}`).toBeGreaterThan(0);
      expect(box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(height);
    }
  await app.close();
});
