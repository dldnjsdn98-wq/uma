/**
 * 우리 패널이 덮은 훈련 메뉴를 이벤트로 잘못 보지 않는지(T03 D150).
 * 훈련 메뉴의 이름 띠와 이벤트 제목 띠는 자리와 색(초록)이 비슷하다. 패널이 스탯 쪽을 덮으면 훈련 화면의 탐침이 빠져
 * 이벤트만 남으므로, 띠 색만으로도 갈려야 한다. 진짜 이벤트는 같은 자리를 덮어도 계속 알아봐야 한다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadPhoneProfiles, loadScreenProfiles, mergeProfiles } from '@uma/capture';
import { createFrameAnalyzer } from '@uma/vision';
import type { NormRect, ScreenKind } from '@uma/schema/capture';
import { ROOT } from './harness.ts';

const profiles = mergeProfiles(loadScreenProfiles(), loadPhoneProfiles());

/** 접은 폴드 스크린샷은 상단 인셋(101px)을 뺀 자리가 게임 영역이다 */
const FOLD_SAFE: NormRect = [0, 101 / 2520, 1, 1 - 101 / 2520];

/** 패널 자리: [왼쪽, 폭, 높이]마다 위에서 아래로 옮긴다(덮는 띠 셋, 오른쪽 절반) */
const PANELS: NormRect[] = (
  [
    [0.1, 0.85, 0.2],
    [0.1, 0.85, 0.3],
    [0.1, 0.85, 0.45],
    [0.5, 0.5, 0.45],
  ] as const
).flatMap(([x, w, h]) =>
  Array.from({ length: 17 }, (_, i): NormRect => [x, i * 0.05, w, h]).filter(
    (r) => r[1] + h <= 1.001,
  ),
);

/** 폭을 width로 줄인 fixture를 패널 자리마다 판별한다 */
async function kinds(name: string, width: number, panels: NormRect[]): Promise<ScreenKind[]> {
  const { data, info } = await sharp(path.join(ROOT, 'fixtures/capture', `${name}.jpg`))
    .resize({ width })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const image = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
  const out: ScreenKind[] = [];
  for (const panel of panels) {
    const analyzer = createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    });
    const seen = await analyzer.ingest(image, {
      profiles,
      occlusions: [panel],
      ...(name.startsWith('fold/fold_') ? { areaCandidates: [FOLD_SAFE] } : {}),
    });
    out.push(seen.kind);
  }
  return out;
}

const WIDTHS = [720, 540];
const cases = (names: string[]) => names.flatMap((n) => WIDTHS.map((w) => [n, w] as const));

describe('패널이 덮은 훈련 메뉴(D150)', () => {
  const menus = [
    ...['a', 'b'].flatMap((set) =>
      ['speed', 'stamina', 'power', 'guts', 'wit'].map((t) => `tablet/tablet_train_${set}_${t}`),
    ),
    'tablet/tablet_training_menu',
    'fold/fold_training_22',
    'fold/unfold_training_06',
    'fold/unfold_training_07',
  ];
  it.each(cases(menus))('%s 폭 %i: 어디를 덮어도 이벤트가 아니다', async (name, width) => {
    const got = await kinds(name, width, PANELS);
    expect(PANELS.filter((_, i) => got[i] === 'training-event')).toEqual([]);
  });
});

describe('패널이 덮은 이벤트(D150)', () => {
  const events = [
    'tablet/tablet_event_scenario',
    'tablet/tablet_event_support_r',
    'tablet/tablet_event_support_sr',
    'tablet/tablet_panel_event_open',
    'fold/fold_training_16',
    'fold/fold_training_30',
    'fold/unfold_training_10',
  ];
  /** 제목 띠 아래를 덮는 자리들 */
  const below = PANELS.filter((r) => r[1] >= 0.29);
  it.each(cases(events))('%s 폭 %i: 제목 아래를 덮어도 이벤트다', async (name, width) => {
    expect(new Set(await kinds(name, width, below))).toEqual(new Set(['training-event']));
  });
});
