import { describe, expect, it, vi } from 'vitest';
import type { LimitBreakSpec, NormRect, ScreenProfile } from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';
import { classifyScreen, detectGameArea, normRect, regionStats, selectProfile } from './screen.ts';
import { limitBreakFromMarks, readLimitBreak, readLimitBreakNear } from './limit-break.ts';
import { createTracker, estimateScroll, majorityVote, scrollSample } from './track.ts';
import {
  binarizeFactorName,
  countStars,
  factorColor,
  findFactorCards,
  findStarBands,
} from './factor.ts';
import { createFrameAnalyzer } from './analyzer.ts';
import type { FeatureMatcher } from './orb.ts';

type Rgb = [number, number, number];
function canvas(w: number, h: number, rgb: Rgb = [250, 248, 242]): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { width: w, height: h, data };
}
function fill(img: RgbaImage, x: number, y: number, w: number, h: number, rgb: Rgb) {
  for (let yy = Math.max(0, y); yy < Math.min(img.height, y + h); yy++)
    for (let xx = Math.max(0, x); xx < Math.min(img.width, x + w); xx++)
      img.data.set(rgb, (yy * img.width + xx) * 4);
}
/** 결정적 무늬(스크롤 추정용 텍스처) */
function pattern(w: number, h: number, seed = 3): RgbaImage {
  const img = canvas(w, h);
  let s = seed;
  const r = () => (s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < 400; i++)
    fill(
      img,
      Math.floor(r() * w),
      Math.floor(r() * h),
      4 + Math.floor(r() * 30),
      3 + Math.floor(r() * 20),
      [Math.floor(r() * 200), Math.floor(r() * 200), Math.floor(r() * 200)],
    );
  return img;
}
function window(src: RgbaImage, top: number, h: number): RgbaImage {
  const out = canvas(src.width, h);
  out.data.set(src.data.subarray(top * src.width * 4, (top + h) * src.width * 4));
  return out;
}

const profile: ScreenProfile = {
  id: 'p',
  label: 'p',
  aspect: 0.5,
  tolerance: 0.03,
  screens: [
    {
      kind: 'owned-cards',
      probes: [{ at: [0, 0, 1, 0.05], color: [110, 190, 70], tolerance: 30 }],
      list: [0, 0.1, 1, 0.8],
    },
    {
      kind: 'support-list',
      probes: [
        { at: [0, 0, 1, 0.05], color: [110, 190, 70], tolerance: 30 },
        { at: [0.4, 0.06, 0.2, 0.02], color: [240, 140, 40], tolerance: 30 },
      ],
    },
  ],
};

describe('screen', () => {
  it('detectGameArea는 검은 여백·테두리를 걷어 낸다', () => {
    const img = canvas(300, 200, [10, 10, 12]);
    fill(img, 100, 20, 100, 160, [200, 210, 220]);
    fill(img, 120, 40, 20, 20, [20, 90, 30]);
    expect(detectGameArea(img)).toEqual({ x: 100, y: 20, width: 100, height: 160 });
    const full = canvas(50, 50, [200, 200, 200]);
    expect(detectGameArea(full)).toEqual({ x: 0, y: 0, width: 50, height: 50 });
  });
  it('selectProfile은 허용 오차 안에서 가장 가까운 비율', () => {
    const q = { ...profile, id: 'q', aspect: 0.46 };
    expect(selectProfile([profile, q], 500, 1000)?.id).toBe('p');
    expect(selectProfile([profile, q], 470, 1000)?.id).toBe('q');
    expect(selectProfile([profile], 1000, 500)).toBeNull();
  });
  it('classifyScreen은 탐침이 모두 맞는 가장 구체적인 레이아웃', () => {
    const img = canvas(200, 400);
    const area = { x: 0, y: 0, width: 200, height: 400 };
    expect(classifyScreen(img, area, profile).kind).toBe('other');
    fill(img, 0, 0, 200, 20, [112, 188, 72]);
    expect(classifyScreen(img, area, profile).kind).toBe('owned-cards');
    fill(img, 80, 24, 40, 8, [238, 142, 44]);
    expect(classifyScreen(img, area, profile).kind).toBe('support-list');
    expect(classifyScreen(img, area, null).kind).toBe('other');
  });
  it('classifyScreen은 앱 오버레이에 가린 탐침을 빼고 판정한다(남은 탐침이 2개·절반 미만이면 그 화면은 제외)', () => {
    const three: ScreenProfile = {
      ...profile,
      screens: [
        {
          kind: 'support-list',
          probes: [
            { at: [0, 0, 1, 0.05], color: [110, 190, 70], tolerance: 30 },
            { at: [0.4, 0.06, 0.2, 0.02], color: [240, 140, 40], tolerance: 30 },
            { at: [0.8, 0.9, 0.15, 0.05], color: [240, 240, 240], tolerance: 30 },
          ],
        },
      ],
    };
    const img = canvas(200, 400);
    const area = { x: 0, y: 0, width: 200, height: 400 };
    fill(img, 0, 0, 200, 20, [112, 188, 72]);
    fill(img, 80, 24, 40, 8, [238, 142, 44]);
    // 오른쪽 아래 탐침 자리에 우리 패널(다른 색)이 찍혔다
    fill(img, 150, 340, 50, 60, [30, 30, 30]);
    expect(classifyScreen(img, area, three).kind).toBe('other');
    const panel = { x: 140, y: 330, width: 60, height: 70 };
    expect(classifyScreen(img, area, three, { occluded: [panel] }).kind).toBe('support-list');
    // 탐침 대부분이 가리면 정하지 않는다
    const big = { x: 0, y: 0, width: 200, height: 40 };
    expect(classifyScreen(img, area, three, { occluded: [big, panel] }).kind).toBe('other');
  });
  it('classifyScreen: 두 화면을 가르는 탐침이 가려 둘 다 맞으면 정하지 않는다', () => {
    const twin: ScreenProfile = {
      ...profile,
      screens: [
        {
          kind: 'owned-cards',
          probes: [
            { at: [0, 0, 1, 0.05], color: [110, 190, 70], tolerance: 30 },
            { at: [0.4, 0.06, 0.2, 0.02], color: [250, 250, 250], tolerance: 30 },
            { at: [0.8, 0.9, 0.15, 0.05], color: [240, 240, 240], tolerance: 30 },
          ],
        },
        {
          kind: 'support-list',
          probes: [
            { at: [0, 0, 1, 0.05], color: [110, 190, 70], tolerance: 30 },
            { at: [0.4, 0.06, 0.2, 0.02], color: [240, 140, 40], tolerance: 30 },
            { at: [0.8, 0.9, 0.15, 0.05], color: [240, 240, 240], tolerance: 30 },
          ],
        },
      ],
    };
    const img = canvas(200, 400);
    const area = { x: 0, y: 0, width: 200, height: 400 };
    fill(img, 0, 0, 200, 20, [112, 188, 72]);
    fill(img, 80, 24, 40, 8, [238, 142, 44]);
    fill(img, 150, 340, 50, 60, [240, 240, 240]);
    expect(classifyScreen(img, area, twin).kind).toBe('support-list');
    // 가르는 탐침(가운데 주황) 자리에 패널
    const panel = { x: 70, y: 20, width: 60, height: 16 };
    expect(classifyScreen(img, area, twin, { occluded: [panel] }).kind).toBe('other');
  });
  it('classifyScreen: 가려서 못 정했을 때 보이는 탐침이 맞은 화면(partial)과 틀린 화면(ruledOut)을 알린다(D488)', () => {
    const probe = (y: number, color: [number, number, number]) => ({
      at: [0.1, y, 0.2, 0.05] as NormRect,
      color,
      tolerance: 20,
    });
    const event: ScreenProfile = {
      ...profile,
      screens: [
        { kind: 'training-event', probes: [probe(0, [230, 130, 80]), probe(0.5, [120, 200, 30])] },
        { kind: 'training-hud', probes: [probe(0, [40, 40, 200]), probe(0.5, [120, 200, 30])] },
      ],
    };
    const area = { x: 0, y: 0, width: 200, height: 400 };
    const see = (color: [number, number, number], occluded?: Rect[]) => {
      const img = canvas(200, 400);
      fill(img, 0, 0, 200, 40, color);
      return classifyScreen(img, area, event, occluded && { occluded });
    };
    const low = { x: 0, y: 180, width: 200, height: 60 };
    expect(see([230, 130, 80], [low])).toMatchObject({
      kind: 'other',
      partial: ['training-event'],
      ruledOut: ['training-hud'],
    });
    // 보이는 탐침이 틀리면 아니다. 다 가렸거나, 가린 것이 없어도 모른다
    const other = see([132, 204, 245], [low]);
    expect(other).not.toHaveProperty('partial');
    expect(other.ruledOut).toEqual(['training-event', 'training-hud']);
    for (const unknown of [see([230, 130, 80], [area]), see([230, 130, 80])]) {
      expect(unknown).not.toHaveProperty('partial');
      expect(unknown).not.toHaveProperty('ruledOut');
    }
    expect(see([230, 130, 80], [{ x: 0, y: 350, width: 50, height: 50 }])).not.toHaveProperty(
      'partial',
    );
  });
  it('분석기: 영역 후보가 여럿이면 모두에서 틀린 화면만 ruledOut이다(D488)', async () => {
    const at = (y: number, color: [number, number, number]) => ({
      at: [0.1, y, 0.8, 0.05] as NormRect,
      color,
      tolerance: 20,
    });
    const screens: ScreenProfile['screens'] = [
      { kind: 'training-event', probes: [at(0, [230, 130, 80]), at(0.5, [120, 200, 30])] },
      { kind: 'training-hud', probes: [at(0.1, [40, 40, 200]), at(0.8, [40, 40, 200])] },
    ];
    // 게임은 위 40px 아래부터다: 전체 프레임으로 보면 이벤트의 첫 탐침이 틀리고, 후보로 보면 맞는다
    const img = canvas(200, 400);
    fill(img, 0, 40, 200, 30, [230, 130, 80]);
    const a = createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    });
    const info = await a.ingest(img, {
      profiles: [{ ...profile, tolerance: 0.1, screens }],
      areaCandidates: [[0, 0.1, 1, 0.9]],
      occlusions: [[0, 0.48, 1, 0.2]],
    });
    expect(info.kind).toBe('other');
    expect(info.partial).toEqual(['training-event']);
    expect(info.ruledOut).toEqual(['training-hud']);
  });
  describe('가르는 띠가 패널에 가렸을 때(D369)', () => {
    const area = { x: 0, y: 0, width: 200, height: 400 };
    const shared: ScreenProfile['screens'][number]['probes'] = [
      { at: [0.04, 0.03, 0.1, 0.02], color: [122, 199, 6], tolerance: 36 },
      { at: [0.35, 0.42, 0.05, 0.02], color: [142, 211, 7], tolerance: 36 },
      { at: [0.33, 0.92, 0.06, 0.02], color: [236, 234, 240], tolerance: 30 },
    ];
    /** 두 상세 화면은 위쪽의 넓은 초록 띠 하나만 다르다 */
    const details: ScreenProfile = {
      ...profile,
      screens: [
        {
          kind: 'factor-detail',
          probes: [
            ...shared,
            { at: [0.05, 0.24, 0.9, 0.02], color: [140, 216, 74], tolerance: 30 },
          ],
        },
        { kind: 'support-detail', probes: shared },
      ],
    };
    const DARK: Rgb = [36, 46, 32];
    const screen = (band: boolean, panel?: Rect) => {
      const img = canvas(200, 400, [250, 248, 250]);
      fill(img, 4, 8, 30, 16, [122, 199, 6]);
      fill(img, 66, 160, 20, 24, [142, 211, 7]);
      fill(img, 60, 360, 30, 24, [236, 234, 240]);
      if (band) fill(img, 10, 86, 180, 26, [140, 216, 74]);
      if (panel) fill(img, panel.x, panel.y, panel.width, panel.height, DARK);
      return img;
    };
    const kind = (img: RgbaImage, panel: Rect, keep?: 'factor-detail') =>
      classifyScreen(img, area, details, { occluded: [panel], ...(keep && { keep }) });
    const wide = { x: 4, y: 80, width: 192, height: 120 };
    const narrow = { x: 18, y: 80, width: 164, height: 120 };

    it('띠의 양옆이 보이면 그것으로 정한다', () => {
      expect(kind(screen(true, narrow), narrow).kind).toBe('factor-detail');
      // 띠가 없는 화면은 틀린 것이 아니라 모르는 것이다: 서포트 상세로 단정하지 않는다
      const r = kind(screen(false, narrow), narrow);
      expect(r.kind).toBe('other');
      expect([...(r.blocked ?? [])].sort()).toEqual(['factor-detail', 'support-detail']);
    });
    it('남은 부분이 뚜렷이 다르면 직전 화면이어도 잇지 않는다', () => {
      expect(kind(screen(true, narrow), narrow, 'factor-detail').kind).toBe('factor-detail');
      expect(kind(screen(false, narrow), narrow, 'factor-detail').kind).toBe('other');
    });
    it('다 가렸으면 정하지 않고 무엇일 수 있는지 알린다. 직전에 보던 화면이면 잇는다', () => {
      const r = kind(screen(true, wide), wide);
      expect(r.kind).toBe('other');
      expect([...(r.blocked ?? [])].sort()).toEqual(['factor-detail', 'support-detail']);
      expect(kind(screen(true, wide), wide, 'factor-detail').kind).toBe('factor-detail');
      // 보이는 탐침이 틀리면 직전 화면이어도 잇지 않는다
      const other = canvas(200, 400, [250, 248, 250]);
      expect(kind(other, wide, 'factor-detail')).toMatchObject({ kind: 'other' });
      expect(kind(other, wide, 'factor-detail').blocked).toBeUndefined();
    });
    it('두 화면이 함께 쓰는 탐침만 가렸으면 그대로 정한다', () => {
      const low = { x: 20, y: 340, width: 160, height: 60 };
      expect(kind(screen(true, low), low).kind).toBe('factor-detail');
      expect(kind(screen(false, low), low).kind).toBe('support-detail');
    });
    it('적힌 차례가 바뀌어 가린 탐침이 없는 화면이 앞에 있어도 정하지 않는다(D437)', () => {
      const turned = { ...details, screens: [...details.screens].reverse() };
      // 가르는 띠만 덮는다
      const band = { x: 4, y: 84, width: 192, height: 32 };
      const r = classifyScreen(screen(true, band), area, turned, { occluded: [band] });
      expect(r.kind).toBe('other');
      expect([...(r.blocked ?? [])].sort()).toEqual(['factor-detail', 'support-detail']);
    });
    it('직전 화면이라도 비긴 화면이 아니면 잇지 않는다(D437)', () => {
      const own = [
        { at: [0.6, 0.6, 0.05, 0.02], color: [250, 248, 250], tolerance: 10 },
        { at: [0.6, 0.7, 0.05, 0.02], color: [250, 248, 250], tolerance: 10 },
      ] as typeof shared;
      const three: ScreenProfile = {
        ...profile,
        screens: [
          ...details.screens.map((s) => ({ ...s, probes: [...s.probes, ...own] })),
          { kind: 'support-list', probes: shared },
        ],
      };
      const see = (keep: 'support-list' | 'support-detail') =>
        classifyScreen(screen(true, wide), area, three, { occluded: [wide], keep }).kind;
      expect(see('support-list')).toBe('other');
      expect(see('support-detail')).toBe('support-detail');
    });
    it('분석기: 패널을 펴는 사이 어긋난 프레임은 넘기고, 다른 화면이 이어지면 잊는다', async () => {
      const a = createFrameAnalyzer({
        matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
        templates: async () => [],
      });
      const norm: NormRect = [wide.x / 200, wide.y / 400, wide.width / 200, wide.height / 400];
      const see = async (img: RgbaImage, panel = true) =>
        (await a.ingest(img, { profiles: [details], ...(panel && { occlusions: [norm] }) })).kind;
      const covered = screen(true, wide);
      // 처음부터 가렸으면 모른다
      expect(await see(covered)).toBe('other');
      expect(await see(screen(true), false)).toBe('factor-detail');
      // 패널은 그려졌는데 자리는 아직 모른다 → 다음 프레임부터 잇는다
      const mid = canvas(200, 400, DARK);
      expect(await see(mid, false)).toBe('other');
      expect(await see(covered)).toBe('factor-detail');
      expect(await see(covered)).toBe('factor-detail');
      for (let i = 0; i < 3; i++) expect(await see(mid, false)).toBe('other');
      expect(await see(covered)).toBe('other');
      // 일시정지 뒤에는 잇지 않는다
      expect(await see(screen(true), false)).toBe('factor-detail');
      a.reset({ keepCalibration: true });
      expect(await see(covered)).toBe('other');
    });
  });
  it('regionStats·normRect', () => {
    const img = canvas(10, 10, [0, 0, 0]);
    fill(img, 0, 0, 5, 10, [255, 255, 255]);
    const s = regionStats(img, { x: 0, y: 0, width: 10, height: 10 });
    expect(s.mean[0]).toBeCloseTo(127.5, 0);
    expect(s.std).toBeGreaterThan(100);
    expect(normRect([0.5, 0.5, 0.25, 0.1], { x: 10, y: 0, width: 100, height: 200 })).toEqual({
      x: 60,
      y: 100,
      width: 25,
      height: 20,
    });
  });
});

describe('readLimitBreak', () => {
  const spec: LimitBreakSpec = {
    first: [0.2, 1.1],
    step: 0.2,
    radius: 0.05,
    count: 4,
    lit: [[250, 200, 50]],
    unlit: [[170, 170, 180]],
    tolerance: 50,
  };
  const art = { x: 10, y: 10, width: 100, height: 130 };
  const draw = (n: number) => {
    const img = canvas(140, 180);
    for (let i = 0; i < 4; i++)
      fill(
        img,
        10 + 20 + i * 20 - 6,
        10 + 143 - 6,
        12,
        12,
        i < n ? [250, 200, 50] : [170, 170, 180],
      );
    return img;
  };
  it.each([0, 1, 2, 3, 4])('%i돌', (n) => {
    expect(readLimitBreak(draw(n), art, spec).value).toBe(n);
  });
  it('모양이 틀리거나 색을 모르면 null', () => {
    expect(limitBreakFromMarks([true, false, true, false])).toBeNull();
    expect(limitBreakFromMarks([true, null, false, false])).toBeNull();
    const img = draw(2);
    fill(img, 10 + 80 - 6, 10 + 143 - 6, 12, 12, [20, 30, 200]);
    expect(readLimitBreak(img, art, spec).value).toBeNull();
    // 그림 밖으로 나가면 모름
    expect(readLimitBreak(draw(2), { ...art, y: 100 }, spec).value).toBeNull();
  });
  it('조금 어긋난 자리도 근처를 찾아 읽는다', () => {
    const off = { ...art, x: art.x + 6, y: art.y - 5 };
    expect(readLimitBreak(draw(3), off, spec).value).toBeNull();
    expect(readLimitBreakNear(draw(3), off, spec).value).toBe(3);
  });
});

describe('estimateScroll', () => {
  const list = pattern(240, 900);
  it('아래·위 스크롤 양을 찾는다', () => {
    const a = window(list, 100, 300);
    const b = window(list, 160, 300);
    const r = estimateScroll(
      scrollSample(a, { x: 0, y: 0, width: 240, height: 300 }),
      scrollSample(b, { x: 0, y: 0, width: 240, height: 300 }),
    );
    // 소수 자리까지 추정한다(표본 1px보다 작은 오차)
    expect(r.ok).toBe(true);
    expect(Math.abs(r.dy - 60)).toBeLessThan(0.25);
    expect(
      Math.abs(
        estimateScroll(
          scrollSample(b, { x: 0, y: 0, width: 240, height: 300 }),
          scrollSample(a, { x: 0, y: 0, width: 240, height: 300 }),
        ).dy + 60,
      ),
    ).toBeLessThan(0.25);
    expect(
      estimateScroll(
        scrollSample(a, { x: 0, y: 0, width: 240, height: 300 }),
        scrollSample(a, { x: 0, y: 0, width: 240, height: 300 }),
      ).dy,
    ).toBe(0);
  });
  it('제자리에 멈춘 패널은 빼고 잰다(D369)', () => {
    const r = { x: 0, y: 0, width: 240, height: 300 };
    const panel = { x: 10, y: 20, width: 220, height: 170 };
    const face = pattern(panel.width, panel.height, 11);
    const shot = (y: number) => {
      const img = window(list, y, 300);
      for (let j = 0; j < panel.height; j++)
        img.data.set(
          face.data.subarray(j * panel.width * 4, (j + 1) * panel.width * 4),
          ((j + panel.y) * 240 + panel.x) * 4,
        );
      return img;
    };
    const at = (occluded: Rect[]) =>
      estimateScroll(
        scrollSample(shot(100), r, 240, occluded),
        scrollSample(shot(130), r, 240, occluded),
      );
    expect(at([]).dy).toBeCloseTo(0, 0);
    const e = at([panel]);
    expect(e.ok).toBe(true);
    expect(Math.abs(e.dy - 30)).toBeLessThan(0.25);
  });
  it('평평한 화면은 믿을 수 없음', () => {
    const flat = scrollSample(canvas(240, 300), { x: 0, y: 0, width: 240, height: 300 });
    expect(estimateScroll(flat, flat).ok).toBe(false);
  });
  it('축소 표본 배율', () => {
    const s = scrollSample(canvas(480, 300), { x: 0, y: 0, width: 480, height: 300 });
    expect(s.scale).toBe(0.5);
    expect([s.width, s.height]).toEqual([240, 150]);
  });
});

describe('tracker·majorityVote', () => {
  it('반경 안이면 같은 key, 밖이면 새 key', () => {
    const t = createTracker<string>(40, 'c');
    const a = t.assign({ x: 100, y: 100 }, () => 'A');
    const b = t.assign({ x: 110, y: 120 }, () => 'B');
    const c = t.assign({ x: 300, y: 100 }, () => 'C');
    expect([a.isNew, b.isNew, c.isNew]).toEqual([true, false, true]);
    expect(b.track.key).toBe(a.track.key);
    expect(b.track.seen).toBe(2);
    expect(t.all().map((x) => x.data)).toEqual(['A', 'C']);
    expect(t.find({ x: 500, y: 500 })).toBeNull();
    t.clear();
    expect(t.all()).toEqual([]);
  });
  it('다수결: null 무시, 과반 없으면 충돌', () => {
    expect(majorityVote(['a', 'a', 'b', null])).toMatchObject({
      value: 'a',
      votes: 2,
      total: 3,
      conflict: false,
    });
    expect(majorityVote(['a', 'b'])).toMatchObject({ value: 'a', conflict: true });
    expect(majorityVote([null, undefined])).toMatchObject({
      value: null,
      total: 0,
      conflict: false,
    });
    expect(majorityVote([1, 2, 2]).tally).toEqual([
      { value: 2, votes: 2 },
      { value: 1, votes: 1 },
    ]);
  });
});

describe('factor cards', () => {
  const GOLD: Rgb = [240, 190, 40];
  /** 2열 인자 카드: 이름 띠(색) + 아래 가운데 별 */
  function factorList(cards: { col: number; y: number; bg: Rgb; stars: number }[]) {
    const img = canvas(600, 600);
    for (const c of cards) {
      const x = c.col * 300 + 20;
      fill(img, x, c.y, 260, 80, c.bg);
      // 이름 글씨처럼 짧은 막대
      for (let i = 0; i < 6; i++)
        fill(
          img,
          x + 40 + i * 25,
          c.y + 12,
          12,
          18,
          c.bg[0] > 200 && c.bg[2] > 200 ? [120, 70, 50] : [255, 255, 255],
        );
      for (let s = 0; s < 3; s++)
        fill(
          img,
          c.col * 300 + 110 + s * 30,
          c.y + 50,
          18,
          18,
          s < c.stars ? GOLD : [200, 200, 205],
        );
    }
    return img;
  }
  it('열별로 카드·별 수·색을 찾는다', () => {
    const img = factorList([
      { col: 0, y: 40, bg: [70, 130, 210], stars: 3 },
      { col: 1, y: 40, bg: [215, 80, 110], stars: 1 },
      { col: 0, y: 200, bg: [90, 175, 95], stars: 2 },
      { col: 1, y: 200, bg: [240, 238, 232], stars: 2 },
    ]);
    const cards = findFactorCards(img, { x: 0, y: 0, width: 600, height: 600 }, 2);
    expect(cards.map((c) => [c.column, c.stars, c.color, c.whiteText])).toEqual([
      [0, 3, 'blue', true],
      [1, 1, 'red', true],
      [0, 2, 'green', true],
      [1, 2, 'white', false],
    ]);
    expect(cards[0]!.name.y).toBeLessThan(90);
    const bin = binarizeFactorName(img, cards[0]!.name, cards[0]!);
    expect(bin.width).toBe(cards[0]!.name.width * 2 + 20);
    // 잉크(검정) 픽셀이 있다
    let ink = 0;
    for (let i = 0; i < bin.data.length; i += 4) if (bin.data[i] === 0) ink++;
    expect(ink).toBeGreaterThan(100);
  });
  it('이름이 목록 위로 잘린 카드는 건너뛴다', () => {
    const img = factorList([{ col: 0, y: -40, bg: [70, 130, 210], stars: 2 }]);
    expect(findFactorCards(img, { x: 0, y: 0, width: 600, height: 600 }, 2)).toEqual([]);
  });
  it('색 규칙·별 줄', () => {
    expect(factorColor([70, 130, 210])).toBe('blue');
    expect(factorColor([215, 80, 110])).toBe('red');
    expect(factorColor([90, 175, 95])).toBe('green');
    expect(factorColor([230, 230, 230])).toBe('white');
    const img = factorList([{ col: 0, y: 40, bg: [70, 130, 210], stars: 2 }]);
    const col = { x: 0, y: 0, width: 300, height: 600 };
    const bands = findStarBands(img, col);
    expect(bands).toHaveLength(1);
    expect(countStars(img, col, bands[0]!)).toBe(2);
  });
});

describe('createFrameAnalyzer', () => {
  const matcher: FeatureMatcher = {
    async match(img) {
      return {
        groups: [
          {
            x: img.width / 2,
            y: img.height / 2,
            hits: [
              {
                id: 'x',
                count: 9,
                ratio: 0.5,
                x: img.width / 2,
                y: img.height / 2,
                box: { x: 0, y: 0, width: img.width, height: img.height },
              },
            ],
          },
        ],
        scale: 1,
        keypoints: 0,
      };
    },
    dispose() {},
  };
  it('판별·스크롤·영역 대조 좌표·프레임 해제', async () => {
    const a = createFrameAnalyzer({ matcher, templates: async () => [], keep: 2 });
    const list = pattern(200, 1200);
    const frame = (top: number) => {
      const img = canvas(200, 400);
      fill(img, 0, 0, 200, 20, [110, 190, 70]);
      const w = window(list, top, 320);
      img.data.set(w.data, 40 * 200 * 4);
      return img;
    };
    const f1 = await a.ingest(frame(0), { profiles: [profile] });
    expect(f1).toMatchObject({
      kind: 'owned-cards',
      profileId: 'p',
      scroll: null,
      list: { x: 0, y: 40, width: 200, height: 320 },
    });
    const f2 = await a.ingest(frame(60), { profiles: [profile] });
    expect(f2.scroll?.ok).toBe(true);
    expect(Math.abs(f2.scroll!.dy - 60)).toBeLessThanOrEqual(2);
    const g = await a.match(f2.id, { x: 0, y: 100, width: 200, height: 100 }, 'cards');
    expect([g[0]!.x, g[0]!.y]).toEqual([100, 150]);
    // 카드 사각형도 확대한 조각 좌표가 아니라 프레임 좌표
    expect(g[0]!.hits[0]!.box).toEqual({ x: 0, y: 100, width: 200, height: 100 });
    const thumb = await a.crop(f2.id, { x: 0, y: 0, width: 200, height: 100 }, 50);
    expect([thumb.width, thumb.height]).toEqual([50, 25]);
    await a.ingest(frame(120), { profiles: [profile] });
    await expect(a.crop(f1.id, { x: 0, y: 0, width: 5, height: 5 })).rejects.toThrow();
    // 수동 영역
    const f4 = await a.ingest(frame(0), { profiles: [profile], manualArea: [0, 0, 0.5, 0.5] });
    expect(f4.area).toEqual({ x: 0, y: 0, width: 100, height: 200 });
    a.reset();
    const f5 = await a.ingest(frame(0), { profiles: [profile] });
    expect(f5.scroll).toBeNull();
  });

  it('템플릿을 기다리는 동안 프레임이 밀려나도 확대 배율을 그대로 쓴다', async () => {
    let ready = () => {};
    const loading = new Promise<void>((r) => (ready = r));
    const widths: number[] = [];
    const a = createFrameAnalyzer({
      matcher: {
        ...matcher,
        match: (img, ...rest) => {
          widths.push(img.width);
          return matcher.match(img, ...rest);
        },
      },
      templates: async () => {
        await loading;
        return [];
      },
      keep: 1,
    });
    const rect = { x: 0, y: 100, width: 200, height: 100 };
    for (const kind of ['cards', 'supports'] as const) {
      const f = await a.ingest(canvas(200, 400), { profiles: [profile] });
      const pending = a.match(f.id, rect, kind);
      await a.ingest(canvas(200, 400), { profiles: [profile] });
      await expect(a.crop(f.id, rect)).rejects.toThrow('released');
      ready();
      const [g] = await pending;
      expect([g!.x, g!.y]).toEqual([100, 150]);
    }
    // 게임 폭 200px → 3배(상한)로 키워 대조한다
    expect(widths).toEqual([600, 600]);
  });

  describe('외부 후보 영역의 고정(D82)', () => {
    // 상태 표시줄 자리(위 8px)를 뺀 후보. 게임은 화면 전체라 자동 영역이 맞다
    const cand: NormRect[] = [[0, 8 / 400, 1, 392 / 400]];
    const green: Rgb = [110, 190, 70];
    /** 평소 화면: 두 영역 모두 판정된다. support면 서포트 목록 */
    const normal = (support = false) => {
      const f = canvas(200, 400);
      fill(f, 0, 0, 200, 30, green);
      if (support) fill(f, 70, 20, 60, 24, [240, 140, 40]);
      return f;
    };
    /** 화면이 바뀌는 순간처럼 머리 띠가 밀려 후보 영역만 판정되는 화면 */
    const shifted = () => {
      const f = canvas(200, 400);
      fill(f, 0, 16, 200, 30, green);
      return f;
    };
    const run = async (a: ReturnType<typeof createFrameAnalyzer>, frames: RgbaImage[]) => {
      const from: string[] = [];
      for (const f of frames)
        from.push((await a.ingest(f, { profiles: [profile], areaCandidates: cand })).areaFrom!);
      return from;
    };
    const times = (n: number, f: () => RgbaImage) => Array.from({ length: n }, f);
    const analyzer = () => createFrameAnalyzer({ matcher, templates: async () => [] });

    it('화면이 바뀌는 순간 한두 프레임 이긴 것으로는 고정하지 않는다', async () => {
      const from = await run(analyzer(), [
        normal(),
        shifted(),
        normal(),
        ...times(2, shifted),
        normal(),
      ]);
      expect(from).toEqual(['auto', 'candidate', 'auto', 'candidate', 'candidate', 'auto']);
    });

    it('자동 영역이 판정하지 못하는 동안 세 프레임 이어서 이기면 고정하고, 계속 못 하면 고정을 지킨다', async () => {
      const from = await run(analyzer(), times(30, shifted));
      expect(from.slice(0, 4)).toEqual(['candidate', 'candidate', 'candidate', 'locked']);
      expect(new Set(from.slice(3))).toEqual(new Set(['locked']));
    });

    it('고정 중에도 다섯 프레임 안에 자동 영역과 다시 겨뤄, 같거나 더 맞으면 푼다', async () => {
      const from = await run(analyzer(), [...times(4, shifted), ...times(8, normal)]);
      expect(from[3]).toBe('locked');
      expect(from.indexOf('auto')).toBeLessThanOrEqual(8);
      expect(from.slice(from.indexOf('auto')).every((x) => x === 'auto')).toBe(true);
    });

    it('멈춘 화면(프레임이 드물게 옴)에서는 시간으로도 다시 겨룬다', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const a = analyzer();
      expect((await run(a, times(4, shifted)))[3]).toBe('locked');
      vi.advanceTimersByTime(2_000);
      expect(await run(a, [normal()])).toEqual(['auto']);
      vi.useRealTimers();
    });

    it('고정한 영역이 한두 프레임 실패해도 고정을 버리지 않는다', async () => {
      const a = analyzer();
      await run(a, times(4, shifted));
      // 두 영역 모두 판정하지 못하는 화면, 자동 영역만 판정하는 화면이 한 번씩 지나간다
      const autoOnly = canvas(200, 400);
      fill(autoOnly, 0, 0, 200, 14, green);
      expect(await run(a, [canvas(200, 400), autoOnly, shifted()])).toEqual([
        'auto',
        'auto',
        'locked',
      ]);
    });

    it('후보 자리가 1px씩 흔들려도 이어서 이긴 것으로 센다', async () => {
      const a = analyzer();
      const from: string[] = [];
      for (const top of [8, 9, 8, 9])
        from.push(
          (
            await a.ingest(shifted(), {
              profiles: [profile],
              areaCandidates: [[0, top / 400, 1, (400 - top) / 400]],
            })
          ).areaFrom!,
        );
      expect(from[3]).toBe('locked');
    });

    it('크기가 바뀌거나 일시정지하면 이어서 이긴 기록을 처음부터 센다', async () => {
      const a = analyzer();
      await run(a, times(2, shifted));
      await run(a, [canvas(210, 420)]);
      expect(await run(a, times(2, shifted))).toEqual(['candidate', 'candidate']);
      a.reset({ keepCalibration: true });
      expect(await run(a, times(4, shifted))).toEqual([
        'candidate',
        'candidate',
        'candidate',
        'locked',
      ]);
    });

    const hud: ScreenProfile = {
      ...profile,
      screens: [
        {
          kind: 'training-hud',
          probes: [
            { at: [0, 0, 1, 0.05], color: green, tolerance: 30 },
            { at: [0, 0, 0.3, 0.05], color: green, tolerance: 30 },
            { at: [0.4, 0.06, 0.2, 0.02], color: [240, 140, 40], tolerance: 30 },
          ],
        },
      ],
    };
    const at = (dy: number) => {
      const f = canvas(200, 400);
      fill(f, 0, dy, 200, 30, green);
      fill(f, 70, dy + 20, 60, 24, [240, 140, 40]);
      return f;
    };

    it('앱 오버레이가 자동 영역의 탐침만 가려도, 제자리에서 맞으면 고정을 푼다', async () => {
      const a = analyzer();
      const o = { profiles: [hud], areaCandidates: cand };
      for (let k = 0; k < 3; k++) await a.ingest(at(16), o);
      expect((await a.ingest(at(16), o)).areaFrom).toBe('locked');
      // 자동 영역의 셋째 탐침(y 24~32)만 가린다: 후보 영역의 같은 탐침은 y 31.5부터
      const occlusions: NormRect[] = [[0.4, 24 / 400, 0.2, 5 / 400]];
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2_000 });
      const f = await a.ingest(at(0), { ...o, occlusions });
      vi.useRealTimers();
      expect([f.kind, f.areaFrom]).toEqual(['training-hud', 'auto']);
    });

    it('앱 오버레이가 자동 영역의 탐침만 계속 가려도, 제자리에서 맞으면 어긋난 후보로 옮겨 가지 않는다', async () => {
      // 자동 영역의 셋째 탐침(y 24~32)에만 걸친다: 후보의 첫 탐침은 y 27.6까지, 셋째는 31.5부터
      const occlusions: NormRect[] = [[0.4, 28 / 400, 0.2, 3 / 400]];
      const a = analyzer();
      const from: string[] = [];
      for (let k = 0; k < 20; k++)
        from.push(
          (await a.ingest(at(0), { profiles: [hud], areaCandidates: cand, occlusions })).areaFrom!,
        );
      expect(from).toEqual(Array.from({ length: 20 }, () => 'auto'));
    });

    it('화면 종류가 바뀌면 바로 다시 겨룬다', async () => {
      const from = await run(analyzer(), [...times(4, shifted), normal(true)]);
      expect(from.slice(3)).toEqual(['locked', 'auto']);
    });
  });

  it('흐름 하나를 초기화해도 다른 흐름의 고정 영역(보정값)은 남는다', async () => {
    const a = createFrameAnalyzer({ matcher, templates: async () => [] });
    // 위 40줄은 회색(게임 밖), 그 아래 영역 맨 위에 초록 머리 띠: 외부 후보 영역만 판정된다
    const img = () => {
      const f = canvas(200, 440, [128, 128, 128]);
      fill(f, 0, 40, 200, 20, [110, 190, 70]);
      return f;
    };
    const cand: NormRect[] = [[0, 40 / 440, 1, 400 / 440]];
    for (const stream of ['import', 'training'])
      for (let k = 0; k < 3; k++) {
        const f = await a.ingest(img(), { profiles: [profile], areaCandidates: cand, stream });
        expect(f.areaFrom).toBe('candidate');
      }
    a.reset({ stream: 'import' });
    // 후보 없이 넣어도 육성 흐름은 고정해 둔 영역을 쓴다
    expect((await a.ingest(img(), { profiles: [profile], stream: 'training' })).areaFrom).toBe(
      'locked',
    );
    // 초기화한 흐름은 고정이 풀렸다
    expect((await a.ingest(img(), { profiles: [profile], stream: 'import' })).areaFrom).not.toBe(
      'locked',
    );
  });

  it('흐름(stream)마다 스크롤 기준·프레임 보관·초기화를 따로 둔다', async () => {
    const a = createFrameAnalyzer({ matcher, templates: async () => [], keep: 2 });
    const list = pattern(200, 1200);
    const frame = (top: number) => {
      const img = canvas(200, 400);
      fill(img, 0, 0, 200, 20, [110, 190, 70]);
      img.data.set(window(list, top, 320).data, 40 * 200 * 4);
      return img;
    };
    // 두 파이프라인이 같은 프레임을 차례로 넣는다(가져오기 + 육성 도우미)
    await a.ingest(frame(0), { profiles: [profile], stream: 'import' });
    const t0 = await a.ingest(frame(0), { profiles: [profile], stream: 'training' });
    await a.ingest(frame(60), { profiles: [profile], stream: 'training' });
    const i1 = await a.ingest(frame(60), { profiles: [profile], stream: 'import' });
    // 흐름을 섞으면 직전 프레임(같은 그림)과 비교해 0이 나왔다
    expect(i1.scroll?.ok).toBe(true);
    expect(Math.abs(i1.scroll!.dy - 60)).toBeLessThanOrEqual(2);
    // 한 흐름의 초기화·보관 상한이 다른 흐름의 프레임을 지우지 않는다
    a.reset({ stream: 'import', keepCalibration: true });
    for (let k = 0; k < 3; k++) await a.ingest(frame(0), { profiles: [profile], stream: 'import' });
    await expect(a.crop(t0.id + 1, { x: 0, y: 0, width: 5, height: 5 })).resolves.toBeTruthy();
    const i2 = await a.ingest(frame(0), { profiles: [profile], stream: 'import' });
    expect(i2.scroll?.dy).toBe(0);
  });
});
