/**
 * 우리 패널이 떠 있는 태블릿 실기기 프레임(fixtures/capture/tablet, APK 120)에서 무엇을 가렸다고 알리는지(T15 D102·D111).
 * 덮인 자리는 네이티브가 알려 주는 패널 사각형 그대로다(그림에서 잼)
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadScreenProfiles, localAnalyzer, trainingCover } from '@uma/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { ROOT } from './harness.ts';

const profiles = loadScreenProfiles();

/** 720×1148 프레임. 패널은 폭이 같고 세로 자리만 다르다 */
async function frame(name: string, top: number, height: number) {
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
  return analyzer.ingest(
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
    { profiles, occlusions: [[51 / 720, top / 1148, 619 / 720, height / 1148]] },
  );
}

describe('태블릿에서 패널이 가린 자리', () => {
  it('이벤트를 읽는 중: 제목이 보이면 이벤트로 알아보고 알리지 않는다', async () => {
    const info = await frame('panel_event_open', 291, 390);
    expect(info.kind).toBe('training-event');
    expect(trainingCover(info, profiles, 'event')).toBeNull();
  });
  it('이벤트 제목을 덮음', async () => {
    const info = await frame('panel_event_title', 154, 390);
    expect(info.kind).toBe('other');
    expect(trainingCover(info, profiles, 'event')).toBe('event');
  });
  it('메인의 턴을 덮음: 메인을 읽다가 그랬으면 턴·스탯', async () => {
    const info = await frame('panel_hud', 34, 390);
    expect(info.kind).toBe('other');
    expect(trainingCover(info, profiles, 'hud')).toBe('hud');
  });
});
