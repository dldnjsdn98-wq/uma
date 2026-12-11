/**
 * 화면비 전체 커버(T04): 같은 화면이 9:16·19.5:9·20:9·21:9와 프로필 사이 비율(0.52·0.47)에서도
 * 판별되고, 위치가 1~2% 어긋난 프레임도 통과하며, 목록 영역이 실제 위치에 맞게 보정되는지 프레임 단위로 본다.
 * 프레임은 합성(기준점 배치를 따르는 화면 틀, fixtures/capture/screens.mjs)이다.
 */
import { describe, expect, it } from 'vitest';
import type { RgbaPixels, ScreenKind } from '@uma/schema/capture';
import { createFrameAnalyzer, resolveProfile, type FeatureMatcher } from '@uma/vision';
import { chrome, fillA, listWindow } from '../../../fixtures/capture/screens.mjs';
import { loadScreenProfiles } from './profiles.ts';

const profiles = loadScreenProfiles();
const matcher: FeatureMatcher = {
  match: async () => ({ groups: [], scale: 1, keypoints: 0 }),
  dispose() {},
};
const analyzer = () => createFrameAnalyzer({ matcher, templates: async () => [] });

const W = 720;
const ASPECTS: [string, number][] = [
  ['9:16', 9 / 16],
  ['0.52(사이)', 0.52],
  ['0.47(사이)', 0.47],
  ['19.5:9', 9 / 19.5],
  ['20:9', 9 / 20],
  ['21:9', 9 / 21],
];
const KINDS: ScreenKind[] = [
  'owned-cards',
  'support-list',
  'support-detail',
  'factor-detail',
  'skill-purchase',
];

function frame(kind: ScreenKind, aspect: number, seed = 1): RgbaPixels {
  const H = Math.round(W / aspect);
  const img = chrome(kind, W, H, seed);
  if (kind === 'support-detail') fillA(img, 0.05, 0.6, 0.15, 0.2, 'center', [60, 60, 80]);
  return img;
}

/** 위치 오차 흉내: 가로 dx·세로 dy(비율) 이동, 세로 sy배(위 기준). 바깥은 가장자리 픽셀 */
function perturb(img: RgbaPixels, o: { dx?: number; dy?: number; sy?: number }): RgbaPixels {
  const { width: w, height: h } = img;
  const out = new Uint8ClampedArray(w * h * 4);
  const dx = Math.round((o.dx ?? 0) * w);
  const dy = (o.dy ?? 0) * h;
  const sy = o.sy ?? 1;
  for (let y = 0; y < h; y++) {
    const srcY = Math.min(h - 1, Math.max(0, Math.round((y - dy) / sy)));
    for (let x = 0; x < w; x++) {
      const srcX = Math.min(w - 1, Math.max(0, x - dx));
      const s = (srcY * w + srcX) * 4;
      out.set(img.data.subarray(s, s + 4), (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data: out };
}

const ingest = (a: ReturnType<typeof analyzer>, img: RgbaPixels) =>
  a.ingest(img, { profiles, manualArea: null });

describe('기준점 레이아웃: 화면비마다 같은 화면을 판별한다', () => {
  for (const [label, aspect] of ASPECTS) {
    it(`${label}: 다섯 화면 판별 + 목록 영역 위치`, async () => {
      const a = analyzer();
      const H = Math.round(W / aspect);
      for (const kind of KINDS) {
        const info = await ingest(a, frame(kind, aspect));
        expect(info.kind, `${label} ${kind}`).toBe(kind);
        if (info.list) {
          const want = listWindow(W, H);
          // 목록 위·아래 끝이 높이 1% 안
          expect(Math.abs(info.list.y - want.top), `${label} ${kind} top`).toBeLessThanOrEqual(
            H * 0.01,
          );
          expect(
            Math.abs(info.list.y + info.list.height - (want.top + want.height)),
            `${label} ${kind} bottom`,
          ).toBeLessThanOrEqual(H * 0.01);
        }
      }
      // 다른 화면(홈)은 대기
      const home = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(180) };
      expect((await ingest(a, home)).kind).toBe('other');
    });
  }

  it('어떤 프로필 tolerance에도 걸리지 않는 비율은 기준점 모델로 계산한 프로필을 쓴다', () => {
    const p = resolveProfile(profiles, 1000, Math.round(1000 / 0.52))!;
    expect(p.id).toMatch(/^portrait-9x16@/);
    expect(p.screens.map((s) => s.kind)).toEqual(expect.arrayContaining(KINDS));
    // 기준 비율은 그대로(기준점 계산이 항등)
    const base = resolveProfile(profiles, 1080, 1920)!;
    expect(base.screens.find((s) => s.kind === 'owned-cards')!.list).toEqual([0, 0.1, 1, 0.79]);
  });
});

describe('위치 오차 흡수', () => {
  const CASES: [string, { dx?: number; dy?: number; sy?: number }][] = [
    ['아래로 1.5%', { dy: 0.015 }],
    ['위로 1%', { dy: -0.01 }],
    ['오른쪽 1% + 아래 1%', { dx: 0.01, dy: 0.01 }],
    ['세로 2% 늘어남', { sy: 1.02 }],
    ['세로 2% 줄고 1% 내려감', { sy: 0.98, dy: 0.01 }],
  ];
  for (const [aspectLabel, aspect] of [ASPECTS[0]!, ASPECTS[5]!, ASPECTS[2]!]) {
    for (const [label, o] of CASES) {
      it(`${aspectLabel} · ${label}: 판별되고 목록 영역이 실제 위치로 보정된다`, async () => {
        const a = analyzer();
        const H = Math.round(W / aspect);
        for (const kind of ['owned-cards', 'factor-detail', 'support-detail'] as ScreenKind[]) {
          const info = await ingest(a, perturb(frame(kind, aspect), o));
          expect(info.kind, kind).toBe(kind);
          if (!info.list) continue;
          const want = listWindow(W, H);
          const sy = o.sy ?? 1;
          const dy = (o.dy ?? 0) * H;
          const top = want.top * sy + dy;
          const bottom = (want.top + want.height) * sy + dy;
          expect(Math.abs(info.list.y - top), `${kind} top`).toBeLessThanOrEqual(H * 0.006);
          expect(
            Math.abs(info.list.y + info.list.height - bottom),
            `${kind} bottom`,
          ).toBeLessThanOrEqual(H * 0.006);
        }
      });
    }
  }

  it('한 번 맞춘 보정값은 같은 소스 동안 재사용한다(기준 띠가 가려진 프레임도), reset은 지운다', async () => {
    const aspect = 9 / 16;
    const H = Math.round(W / aspect);
    const o = { dy: 0.008, sy: 1.01 }; // 아래 끝에서 약 1.7% 어긋남
    const shifted = (seed: number) => perturb(frame('owned-cards', aspect, seed), o);
    const want = listWindow(W, H).top * o.sy + o.dy * H;
    /** 하단 메뉴 띠 대부분을 가린 프레임(팝업 등): 탐침은 맞지만 아래 기준 띠를 못 찾아 배율을 구할 수 없다 */
    const covered = () => {
      const img = shifted(2);
      for (let y = Math.round(0.95 * H); y < H; y++)
        for (let x = 0; x < W; x++) img.data.set([250, 248, 242, 255], (y * W + x) * 4);
      return img;
    };
    const a = analyzer();
    const first = await ingest(a, shifted(1));
    expect(Math.abs(first.list!.y - want)).toBeLessThanOrEqual(H * 0.006);
    const again = await ingest(a, covered());
    expect(again.kind).toBe('owned-cards');
    expect(again.list).toEqual(first.list); // 같은 보정값
    // 재개(keepCalibration)는 남기고, 새 세션(reset)은 지운다
    a.reset({ keepCalibration: true });
    expect((await ingest(a, covered())).list).toEqual(first.list);
    a.reset();
    const fresh = await ingest(a, covered());
    expect(fresh.list).not.toEqual(first.list);
  });
});

describe('판정 진단(개발용, diagnostics)', () => {
  it('켜면 후보별 탐침 결과를 담고, 끄면 담지 않는다', async () => {
    const a = analyzer();
    const aspect = 720 / 1640; // 실기기 진단값의 비율(0.4390)
    const H = 1640;
    const img = frame('owned-cards', aspect);
    // 하단 메뉴를 다른 색으로 바꾼 화면: 보유 화면 탐침 3개 중 2개만 맞는다
    for (let y = Math.round(0.9 * H); y < H; y++)
      for (let x = 0; x < W; x++) img.data.set([200, 30, 30, 255], (y * W + x) * 4);
    const off = await a.ingest(img, { profiles, manualArea: null });
    expect(off.candidates).toBeUndefined();
    const on = await a.ingest(img, { profiles, manualArea: null, diagnostics: true });
    expect(on.kind).toBe('other');
    const top = on.candidates![0]!;
    expect(top).toMatchObject({ kind: 'owned-cards', origin: 'base', hits: 2, total: 3 });
    expect(top.misses).toEqual([{ index: 2, want: [40, 40, 50], got: expect.any(Array) }]);
    expect(top.misses[0]!.got[0]).toBeGreaterThan(150);
    // 그 비율의 예외 프로필(phone.json portrait-tall 육성 화면)은 'override'로 표시
    expect(on.candidates!.some((c) => c.origin === 'override') || on.candidates!.length === 4).toBe(
      true,
    );
  });
});

describe('넓은 화면의 가운데 9:16 기둥(폴더블 펼침, 0.90)', () => {
  /** 0.90 화면: 가운데에 9:16 게임 UI, 좌우는 무늬 있는 배경 아트(검은 띠가 아님) */
  function unfolded(o: { shift?: number; kind?: ScreenKind } = {}) {
    const H = 800;
    const Wf = 720;
    const gw = Math.round(H * (9 / 16));
    const kind = o.kind ?? 'owned-cards';
    const game = chrome(kind, gw, H, 1);
    if (kind === 'support-detail') fillA(game, 0.05, 0.6, 0.15, 0.2, 'center', [60, 60, 80]);
    const data = new Uint8ClampedArray(Wf * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < Wf; x++) {
        // 줄무늬·격자 배경(평평하지 않아 자동 자르기가 걷지 못함)
        const v = ((x >> 3) + (y >> 3)) % 2 ? 150 : 90;
        data.set([v, (v + x) % 255, 200 - (y % 60), 255], (y * Wf + x) * 4);
      }
    const x0 = Math.round((Wf - gw) / 2 + (o.shift ?? 0) * Wf);
    for (let y = 0; y < H; y++)
      data.set(game.data.subarray(y * gw * 4, (y + 1) * gw * 4), (y * Wf + x0) * 4);
    return { img: { width: Wf, height: H, data }, x0, gw, H };
  }

  it('가운데 기둥을 게임 영역으로 찾아 판정하고, 같은 소스 동안 고정한다', async () => {
    const a = analyzer();
    const u = unfolded();
    const info = await ingest(a, u.img);
    expect(info.kind).toBe('owned-cards');
    expect(Math.abs(info.area.x - u.x0)).toBeLessThanOrEqual(u.gw * 0.03);
    expect(info.area.width).toBe(u.gw);
    // 다음 프레임(다른 화면)도 고정된 기둥에서 판정
    const next = await ingest(a, unfolded({ kind: 'factor-detail' }).img);
    expect(next.kind).toBe('factor-detail');
    expect(next.area).toEqual(info.area);
  });

  it('UI가 가로로 2% 어긋나도 기둥 탐색(±3%)으로 찾는다', async () => {
    const u = unfolded({ shift: 0.02 });
    const info = await ingest(analyzer(), u.img);
    expect(info.kind).toBe('owned-cards');
    expect(Math.abs(info.area.x - u.x0)).toBeLessThanOrEqual(u.img.width * 0.01);
  });

  it('외부(T19) 후보 영역을 받아 같은 점수로 겨룬다', async () => {
    const u = unfolded();
    const a = analyzer();
    const r = [u.x0 / u.img.width, 0, u.gw / u.img.width, 1] as [number, number, number, number];
    const info = await a.ingest(u.img, { profiles, manualArea: null, areaCandidates: [r] });
    expect(info.kind).toBe('owned-cards');
    expect(Math.abs(info.area.x - u.x0)).toBeLessThanOrEqual(1);
  });

  it('새 세션(reset)은 고정을 풀고, 재개(keepCalibration)는 유지한다', async () => {
    const a = analyzer();
    const first = await ingest(a, unfolded().img);
    a.reset({ keepCalibration: true });
    expect((await ingest(a, unfolded({ kind: 'support-list' }).img)).area).toEqual(first.area);
    a.reset();
    // 고정이 풀려도 다시 찾는다
    expect((await ingest(a, unfolded().img)).kind).toBe('owned-cards');
  });
});
