/**
 * 화면비 대응(T24): 실제 캡처를 다른 화면비로 다시 짜서 읽는다. 모든 화면비의 표는
 * `pnpm --filter @uma/tool-capture-check reframe`로 만들고, 여기서는 도구가 맞는지와 대표 화면비만 본다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import { isOverrideLayout, resolveProfile } from '@uma/vision';
import { hasKoreanFont, nodeOcr, ROOT } from './harness.ts';
import { CASES, FOLD, measure, original, read, readUnderPanel, TARGETS } from './reframe-read.ts';
import { p, reframe, TABLET, type Piece, type Screen, type Target } from './reframe.ts';

/** 견줄 때의 폭(px) */
const WIDTH = 480;
interface Gray {
  width: number;
  height: number;
  data: Buffer;
}
async function gray(img: sharp.Sharp): Promise<Gray> {
  const { data, info } = await img
    .resize({ width: WIDTH })
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

/** made의 그 자리 그림이 real에서는 어디에 있는지. 위아래 5%, 좌우 10px 안에서 가장 닮은 곳까지의 거리 */
function shift(made: Gray, real: Gray, r: { x: number; y: number; width: number; height: number }) {
  const [x0, y0, w, h] = [r.x, r.y, r.width, r.height].map(Math.round) as [
    number,
    number,
    number,
    number,
  ];
  const patch = (g: Gray, dx: number, dy: number) => {
    const v = new Float64Array(w * h);
    let mean = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        mean += v[y * w + x] = g.data[(y0 + dy + y) * g.width + x0 + dx + x]!;
    mean /= v.length;
    let sq = 0;
    for (let i = 0; i < v.length; i++) sq += (v[i]! -= mean) ** 2;
    return { v, sq };
  };
  const a = patch(made, 0, 0);
  let best = { score: 0, dx: 0, dy: 0 };
  const range = Math.round(real.height * 0.05);
  for (let dy = -range; dy <= range; dy++)
    for (let dx = -10; dx <= 10; dx++) {
      if (y0 + dy < 0 || y0 + dy + h > real.height || x0 + dx < 0 || x0 + dx + w > WIDTH) continue;
      const b = patch(real, dx, dy);
      let dot = 0;
      for (let i = 0; i < a.v.length; i++) dot += a.v[i]! * b.v[i]!;
      const score = dot / Math.sqrt(a.sq * b.sq || 1);
      if (score > best.score) best = { score, dx, dy };
    }
  return best;
}

const OPEN: Target = { aspect: 0.9 };

const TOP = {
  제목: p('left', 'top', 0.02, 0, 0.23, 0.025),
  '남은 턴': p('center', 'top', 0.068, 0.03, 0.235, 0.055),
  목표: p('center', 'top', 0.25, 0.06, 0.33, 0.1),
  체력: p('center', 'top', 0.255, 0.112, 0.325, 0.142),
};
const MENU = p('right', 'bottom', 0.855, 0.932, 0.955, 0.99);
const DETAIL = {
  '창 제목': p('center', 'middle', 0.07, 0.03, 0.25, 0.065),
  탭: p('center', 'middle', 0.62, 0.415, 0.9, 0.44),
  '[닫기]': p('center', 'middle', 0.32, 0.895, 0.68, 0.95),
};
const LIST = {
  제목: p('left', 'top', 0.02, 0.005, 0.4, 0.035),
  '[돌아간다]': p('left', 'bottom', 0.03, 0.815, 0.16, 0.865),
  홈: p('center', 'bottom', 0.4, 0.915, 0.6, 0.985),
};

describe('옮긴 그림이 실제 폴드 화면과 같은 자리에 놓인다', () => {
  it.each<[string, string, Screen, Target, Record<string, Piece>]>([
    [
      'hud_left09',
      'fold_training_21',
      TABLET.main,
      FOLD,
      { ...TOP, 휴식: p('center', 'bottom', 0.09, 0.735, 0.3, 0.815), 메뉴: MENU },
    ],
    [
      'hud_left09',
      'unfold_training_16',
      TABLET.main,
      OPEN,
      {
        ...TOP,
        휴식: p('center', 'bottom', 0.09, 0.735, 0.3, 0.815),
        힌트: p('right', 'top', 0.86, 0.16, 0.975, 0.225),
        '건설 계획': p('left', 'top', 0.02, 0.235, 0.19, 0.26),
        메뉴: MENU,
      },
    ],
    [
      'train_a_speed',
      'fold_training_22',
      TABLET.menu,
      FOLD,
      {
        ...TOP,
        '훈련 이름': p('left', 'top', 0.02, 0.18, 0.2, 0.215),
        근성: p('center', 'bottom', 0.51, 0.81, 0.63, 0.88),
        '[돌아간다]': p('left', 'bottom', 0.03, 0.935, 0.17, 0.985),
      },
    ],
    [
      'event_support_sr',
      'fold_training_30',
      TABLET.event,
      FOLD,
      {
        '첫 선택지': p('center', 'center', 0.8, 0.532, 0.92, 0.592),
        '둘째 선택지': p('center', 'center', 0.8, 0.62, 0.92, 0.68),
        '선택지 효과': p('center', 'center', 0.76, 0.708, 0.91, 0.735),
        메뉴: p('right', 'bottom', 0.74, 0.932, 0.835, 0.99),
      },
    ],
    ['factor_top', 'fold_factor_01', TABLET.dialog, FOLD, DETAIL],
    ['factor_top', 'unfold_factor_01', TABLET.dialog, OPEN, DETAIL],
    [
      'learn143_confirm',
      'fold_reroll_confirm',
      TABLET.dialog,
      FOLD,
      { '창 제목': DETAIL['창 제목'], 취소: p('center', 'middle', 0.13, 0.895, 0.47, 0.95) },
    ],
    ['owned_uma_01', 'fold_owned_uma_01', TABLET.owned, FOLD, LIST],
    ['owned_uma_01', 'unfold_owned_01', TABLET.owned, OPEN, LIST],
  ])('%s → %s', async (from, to, screen, target, marks) => {
    const { image, place } = await reframe(`tablet/tablet_${from}.jpg`, screen, target);
    const { width, height } = image;
    const made = await gray(sharp(image.data, { raw: { width, height, channels: 4 } }));
    const real = await gray(sharp(path.join(ROOT, `fixtures/capture/fold/${to}.jpg`)));
    const k = WIDTH / width;
    for (const [name, mark] of Object.entries(marks)) {
      const r = place(mark);
      const s = shift(made, real, {
        x: Math.max(0, r.x * k),
        y: Math.max(0, r.y * k),
        width: r.width * k,
        height: r.height * k,
      });
      expect(s.score, name).toBeGreaterThan(0.6);
      expect(Math.max(Math.abs(s.dx), Math.abs(s.dy)), name).toBeLessThanOrEqual(1);
    }
  });
});

it('선택지가 다섯이어도 맨 위까지 찾는 범위에 든다: 선택지는 화면비가 달라도 가운데에 붙는다(D364)', () => {
  // 태블릿에서 마지막 선택지의 가운데는 0.65, 간격은 0.0875
  const first = 0.65 - 0.0875 * 4;
  for (const { aspect } of Object.values(TARGETS)) {
    const k = Math.min(1, aspect / (9 / 16));
    const { screens } = resolveProfile(loadScreenProfiles(), 1000 * aspect, 1000)!;
    const events = screens.filter((x) => x.kind === 'training-event' && !isOverrideLayout(x));
    expect(events.length).toBeGreaterThan(0);
    for (const s of events) {
      const [c0, c1] = [s.regions!.choice0!, s.regions!.choice1!];
      const top = c0[1] - 2.5 * (c1[1] - c0[1]);
      expect(top, `${aspect}`).toBeLessThan(0.5 + (first - 0.5) * k - c0[3] / 2);
    }
  }
});

it('스킬 화면의 마지막 줄 사건에 Pt가 없으면 앞에서 읽은 Pt를 지운다(B13)', async () => {
  const image = await original('tablet/tablet_skill132_circle_before.jpg');
  expect((await read([image])).values.skillPt).toBe(596);
  const covered = await read([image, image], { occlusions: [[], [[0.7, 0.3, 0.15, 0.06]]] });
  expect(covered.kind).toBe('training-skills');
  expect(covered.values.skillPt).toBeNull();
});

describe.skipIf(!hasKoreanFont)('옮긴 화면을 원본과 같게 읽는다', () => {
  const ocr = nodeOcr();
  afterAll(() => ocr.dispose());
  const all = ['20:9 노치·막대', '펼친 폴드 0.90'];

  it.each(CASES)(
    '$name',
    async (c) => {
      // 카드 대조는 오래 걸려 한 화면비만 본다
      const targets = c.cards ? all.slice(0, 1) : all;
      const got = await measure(c, targets, ocr, 1);
      for (const t of targets) {
        const { kinds, runs, same, missing, wrong } = got[t]!;
        expect({ kinds, missing, wrong }, t).toEqual({ kinds: runs, missing: [], wrong: [] });
        expect(same).toBeGreaterThan(0);
      }
    },
    60_000,
  );

  // 패널의 아래 끝 높이: 0.115는 앱이 처음 두는 자리, 나머지는 더 위로 옮긴 자리
  it.each([0.115, 0.19, 0.27])(
    '라이트 패널의 아래 끝을 선택지로 세지 않는다(D365): %f',
    async (up) => {
      const shot = { file: 'tablet/tablet_event_support_sr.jpg', screen: TABLET.event };
      const { kind, same, missing, wrong } = await readUnderPanel(shot, FOLD, up, ocr);
      expect({ kind, same, missing, wrong }).toEqual({
        kind: 'training-event',
        same: 4,
        missing: [],
        wrong: [],
      });
    },
    30_000,
  );

  it('패널이 통째로 가렸던 선택지를 패널을 치우면 되찾는다(D365)', async () => {
    const shot = { file: 'tablet/tablet_event_legend_dinner.jpg', screen: TABLET.event };
    // 첫 단추(가운데에서 위로 0.11~0.005)를 덮는 자리
    const up = 0.005;
    expect((await readUnderPanel(shot, FOLD, up, ocr)).wrong).toContain('choices: 3 → 2');
    const { missing, wrong } = await readUnderPanel(shot, FOLD, up, ocr, true);
    expect({ missing, wrong }).toEqual({ missing: [], wrong: [] });
  }, 30_000);

  it('패널을 치우는 순간에 아직 찍힌 패널을 선택지로 읽지 않는다(D365)', async () => {
    const shot = { file: 'tablet/tablet_event_support_sr.jpg', screen: TABLET.event };
    const { missing, wrong } = await readUnderPanel(shot, FOLD, 0.19, ocr, true);
    expect({ missing, wrong }).toEqual({ missing: [], wrong: [] });
  }, 30_000);
});
