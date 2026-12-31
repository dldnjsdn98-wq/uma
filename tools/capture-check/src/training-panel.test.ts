/**
 * 우리 패널이 떠 있는 태블릿 실기기 프레임(fixtures/capture/tablet, APK 120)에서 무엇을 가렸다고 알리는지(T15 D102·D111).
 * 덮인 자리는 네이티브가 알려 주는 패널 사각형 그대로다(그림에서 잼)
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadScreenProfiles, localAnalyzer, trainingCover } from '@uma/capture';
import { createFrameAnalyzer } from '@uma/vision';
import type { NormRect } from '@uma/schema/capture';
import { ROOT } from './harness.ts';

const profiles = loadScreenProfiles();

/** 720×1148 프레임. 패널은 폭이 같고 세로 자리만 다르다 */
async function frame(name: string, ...panels: NormRect[]) {
  return (await frames(name, panels))[0]!;
}
/** 같은 화면에서 창이 차례로 바뀔 때 */
async function frames(name: string, ...steps: NormRect[][]) {
  const { data, info } = await sharp(
    path.join(ROOT, 'fixtures/capture/tablet', `tablet_${name}.jpg`),
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const analyzer = localAnalyzer(
    createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    }),
  );
  const one = (occlusions: NormRect[]) =>
    analyzer.ingest(
      {
        index: 0,
        at: 0,
        width: info.width,
        height: info.height,
        pixels: {
          width: info.width,
          height: info.height,
          data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
        },
      },
      { profiles, occlusions },
    );
  const out = [];
  for (const s of steps) out.push(await one(s));
  return out;
}

const at = (top: number, height: number): NormRect => [
  51 / 720,
  top / 1148,
  619 / 720,
  height / 1148,
];

describe('태블릿에서 패널이 가린 자리', () => {
  it('이벤트를 읽는 중: 제목이 보이면 이벤트로 알아보고 알리지 않는다', async () => {
    const info = await frame('panel_event_open', at(291, 390));
    expect(info.kind).toBe('training-event');
    expect(trainingCover(info, profiles, 'event')).toBeNull();
  });
  it('이벤트 제목을 덮음', async () => {
    const info = await frame('panel_event_title', at(154, 390));
    expect(info.kind).toBe('other');
    expect(trainingCover(info, profiles, 'event')).toBe('event');
    // 메인에서 바로 이어졌거나 처음 보는 화면이어도 안다
    expect(trainingCover(info, profiles, 'hud')).toBe('event');
    expect(trainingCover(info, profiles)).toBe('event');
  });
  it('메인의 턴을 덮음: 메인을 읽다가 그랬으면 턴·스탯', async () => {
    const info = await frame('panel_hud', at(34, 390));
    expect(info.kind).toBe('other');
    expect(trainingCover(info, profiles, 'hud')).toBe('hud');
  });
});

describe('이벤트가 아닌 화면에서 제목 자리를 덮음(D488)', () => {
  /** 이벤트 제목 자리(위에서 0.19)를 모두 덮는 자리들 */
  const PANELS: NormRect[] = [
    [0.1, 0.15, 0.85, 0.34],
    [0.24, 0.14, 0.58, 0.46],
    [0.1, 0.1, 0.85, 0.3],
    [0.02, 0.17, 0.7, 0.1],
  ];
  it.each([
    'island_plan',
    'start',
    'inherit132_1',
    'learn143_done',
    'skill_buy_confirm',
    'runner_skill_top',
    'effect159_two_hints',
  ])('%s: 알리지 않는다', async (name) => {
    for (const panel of PANELS) {
      const info = await frame(name, panel);
      expect(trainingCover(info, profiles), `${panel}`).toBeNull();
      // 이벤트를 읽다가 패널을 편 채 넘어온 것이어도 같다
      expect(trainingCover(info, profiles, 'event'), `${panel}`).toBeNull();
    }
  });
  it('event132_title_covered: 캡처에 찍힌 패널과 버블 그대로 알린다', async () => {
    const info = await frame(
      'event132_title_covered',
      [0.0047, 0.239, 0.0717, 0.0449],
      [0.1962, 0.1625, 0.5828, 0.4022],
    );
    expect(info.kind).toBe('other');
    expect(trainingCover(info, profiles)).toBe('event');
  });
  it.each(['event152_choice', 'event_support_sr', 'event_scenario', 'event_hint_hanshin'])(
    '%s: 진짜 이벤트는 알린다',
    async (name) => {
      for (const panel of PANELS) {
        const info = await frame(name, panel);
        expect(trainingCover(info, profiles), `${panel}`).toBe('event');
        expect(trainingCover(info, profiles, 'event'), `${panel}`).toBe('event');
      }
      // 화면을 알아보는 자리가 모두 덮이면 모른다: 읽던 이벤트는 잇고, 처음 보는 화면이면 알리지 않는다
      const all = await frame(name, [0, 0, 0.95, 0.4]);
      expect(trainingCover(all, profiles, 'event')).toBe('event');
      expect(trainingCover(all, profiles)).toBeNull();
    },
  );
});

it('인자 화면을 보다가 패널을 펴도 [선택지 효과] 창으로 보지 않는다(D469의 회귀)', async () => {
  // [선택지 효과] 창의 빨간 줄 자리(0.18), 인자 화면의 스탯 줄(0.24)과 탭(0.42)을 함께 덮는다
  for (const y of [0.1, 0.13, 0.16]) {
    const seen = await frames('factor153_mid', [], [[0.1, y, 0.85, 0.35]]);
    expect(
      seen.map((i) => i.kind),
      `${y}`,
    ).toEqual(['factor-detail', 'factor-detail']);
  }
});
