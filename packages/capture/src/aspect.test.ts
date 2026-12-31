/**
 * 화면비 전체 커버(T04): 같은 화면이 9:16·19.5:9·20:9·21:9와 프로필 사이 비율(0.52·0.47)에서도
 * 판별되고, 위치가 1~2% 어긋난 프레임도 통과하며, 목록 영역이 실제 위치에 맞게 보정되는지 프레임 단위로 본다.
 * 프레임은 합성(기준점 배치를 따르는 화면 틀, fixtures/capture/screens.mjs)이다.
 */
import { describe, expect, it } from 'vitest';
import type { RgbaPixels, ScreenKind } from '@uma/schema/capture';
import { createFrameAnalyzer, resolveProfile, type FeatureMatcher } from '@uma/vision';
import { chrome, fillA, listWindow } from '../../../fixtures/capture/screens.mjs';
import synthetic from '../../../fixtures/capture/synthetic-profiles.json' with { type: 'json' };
import { loadPhoneProfiles, loadScreenProfiles, mergeProfiles } from './profiles.ts';

/** 합성 화면 전용 프로필(+ 폰 프로필 예외): 기준점 모델 자체를 합성 틀로 본다. 앱 기본 프로필은 실기기 보정값 */
const profiles = mergeProfiles(loadScreenProfiles(synthetic), loadPhoneProfiles());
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

describe('넓은 화면: 높이 기준 배율 + 가로 기준점(폴더블 펼침 0.90·태블릿)', () => {
  const H = 800;
  const WIDE: [string, number][] = [
    ['3:4 태블릿(0.75)', 0.75],
    ['폴드 펼침(0.90)', 0.9],
    ['정사각(1.0)', 1],
  ];
  const wideFrame = (kind: ScreenKind, aspect: number, seed = 1) => {
    const Wd = Math.round(H * aspect);
    const img = chrome(kind, Wd, H, seed);
    if (kind === 'support-detail') fillA(img, 0.05, 0.6, 0.15, 0.2, 'center', [60, 60, 80]);
    return img;
  };

  for (const [label, aspect] of WIDE) {
    it(`${label}: 다섯 화면 판별 + 목록 영역(가운데, 폭 = 높이 비례)`, async () => {
      const a = analyzer();
      const Wd = Math.round(H * aspect);
      for (const kind of KINDS) {
        const info = await ingest(a, wideFrame(kind, aspect));
        expect(info.kind, `${label} ${kind}`).toBe(kind);
        expect(info.area.width, `${label} ${kind} 영역`).toBe(Wd);
        if (!info.list || kind === 'factor-detail') continue;
        const want = listWindow(Wd, H);
        expect(Math.abs(info.list.x - want.left), `${kind} left`).toBeLessThanOrEqual(Wd * 0.01);
        expect(Math.abs(info.list.width - want.width), `${kind} width`).toBeLessThanOrEqual(
          Wd * 0.01,
        );
        expect(Math.abs(info.list.y - want.top), `${kind} top`).toBeLessThanOrEqual(H * 0.01);
      }
    });
  }

  it('제목 띠는 왼쪽 끝, 하단 메뉴·목록은 가운데에 옮기고 타일 폭도 높이 비례로 줄인다', () => {
    const p = resolveProfile(profiles, 900, 1000)!;
    const s = p.screens.find((x) => x.kind === 'owned-cards')!;
    const k = 0.5625 / 0.9;
    const header = s.probes[0]!.at;
    expect(header[0]).toBeCloseTo(0.42 * k, 6); // 왼쪽 기준: 높이 단위 거리
    expect(header[1]).toBeCloseTo(0.008, 6); // 세로는 높이 비례
    expect(s.list![0]).toBeCloseTo(0.5 - 0.5 * k, 6);
    expect(s.list![2]).toBeCloseTo(k, 6);
    expect(s.list![1]).toBeCloseTo(0.1, 6);
    expect(s.tile!.width).toBeCloseTo(0.157 * k, 6);
    // 기준점이 없는(scale) 육성 화면은 예전처럼 전체 비례
    const hud = p.screens.find((x) => x.kind === 'training-hud')!;
    expect(hud.probes[0]!.at).toEqual([0.42, 0.008, 0.33, 0.035]);
  });

  it('가운데 9:16 기둥만 잘라 보면 왼쪽 끝 제목 띠가 잘려 판별하지 않는다(기둥 자르기를 쓰지 않는 이유)', async () => {
    const img = wideFrame('owned-cards', 0.9);
    const gw = Math.round(H * 0.5625);
    const x0 = Math.round((img.width - gw) / 2);
    const info = await analyzer().ingest(img, {
      profiles,
      manualArea: [x0 / img.width, 0, gw / img.width, 1],
    });
    expect(info.kind).toBe('other');
  });

  for (const [label, o] of [
    ['아래로 1%', { dy: 0.01 }],
    ['오른쪽 1%', { dx: 0.01 }],
    ['세로 2% 늘어남', { sy: 1.02 }],
  ] as [string, { dx?: number; dy?: number; sy?: number }][]) {
    it(`폴드 펼침 · ${label}: 판별되고 목록 위치가 보정된다`, async () => {
      const a = analyzer();
      const Wd = Math.round(H * 0.9);
      for (const kind of ['owned-cards', 'support-detail', 'factor-detail'] as ScreenKind[]) {
        const info = await ingest(a, perturb(wideFrame(kind, 0.9), o));
        expect(info.kind, kind).toBe(kind);
        if (!info.list) continue;
        const want = listWindow(Wd, H);
        const top = want.top * (o.sy ?? 1) + (o.dy ?? 0) * H;
        expect(Math.abs(info.list.y - top), `${kind} top`).toBeLessThanOrEqual(H * 0.006);
      }
    });
  }
});

describe('외부 게임 영역 후보(areaCandidates, 검은 띠 없는 필러박스)', () => {
  /** 0.90 프레임 가운데에 9:16 게임 화면 전체를 넣고 좌우는 무늬 배경(게임이 기둥으로 그려지는 경우) */
  function boxed(kind: ScreenKind = 'owned-cards') {
    const H = 800;
    const Wf = 720;
    const gw = Math.round(H * (9 / 16));
    const game = chrome(kind, gw, H, 1);
    const data = new Uint8ClampedArray(Wf * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < Wf; x++) {
        const v = ((x >> 3) + (y >> 3)) % 2 ? 150 : 90;
        data.set([v, (v + x) % 255, 200 - (y % 60), 255], (y * Wf + x) * 4);
      }
    const x0 = Math.round((Wf - gw) / 2);
    for (let y = 0; y < H; y++)
      data.set(game.data.subarray(y * gw * 4, (y + 1) * gw * 4), (y * Wf + x0) * 4);
    const r = [x0 / Wf, 0, gw / Wf, 1] as [number, number, number, number];
    return { img: { width: Wf, height: H, data }, x0, r };
  }

  /** 세 프레임 이어서 이겨야 고정된다(D82) */
  async function lockOn(a: ReturnType<typeof analyzer>, u: ReturnType<typeof boxed>) {
    const o = { profiles, manualArea: null, areaCandidates: [u.r] };
    for (let k = 0; k < 2; k++) await a.ingest(u.img, o);
    return a.ingest(u.img, o);
  }

  it('후보 영역을 같은 점수로 겨뤄 이기면 판정하고, 같은 소스 동안 고정한다', async () => {
    const a = analyzer();
    const u = boxed();
    const info = await lockOn(a, u);
    expect(info.kind).toBe('owned-cards');
    expect(Math.abs(info.area.x - u.x0)).toBeLessThanOrEqual(1);
    // 후보 없이 와도 고정된 영역에서 판정
    const next = await ingest(a, boxed('factor-detail').img);
    expect(next.kind).toBe('factor-detail');
    expect(next.area).toEqual(info.area);
  });

  it('새 세션(reset)은 고정을 풀고, 재개(keepCalibration)는 유지한다', async () => {
    const a = analyzer();
    const u = boxed();
    const first = await lockOn(a, u);
    a.reset({ keepCalibration: true });
    expect((await ingest(a, boxed('support-list').img)).area).toEqual(first.area);
    a.reset();
    expect((await ingest(a, boxed('support-list').img)).area).not.toEqual(first.area);
  });
});
