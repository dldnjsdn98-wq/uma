/**
 * 힌트 칸이 둘인 [선택지 효과] 창(D469, truth-159.json)을 인자·서포트 화면으로 보지 않는다. 창이 떠오르는 동안에는 몇 px
 * 밀리거나 작고, 그때는 인자 화면과 두 초록 띠의 자리가 겹쳤다
 */
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadPhoneProfiles, loadScreenProfiles, mergeProfiles } from '@uma/capture';
import type { NormRect } from '@uma/schema/capture';
import { createFrameAnalyzer } from '@uma/vision';
import { deviceFrames, HEIGHT, WIDTH } from './device-frames.ts';
import { ROOT } from './harness.ts';

const FILE = path.join(ROOT, 'fixtures/capture/tablet/tablet_effect159_two_hints.jpg');
const BUBBLE: NormRect = [0, 0.735, 0.08, 0.05];

/** 처리하는 프레임을 가운데에서 scale배로 하고 dy만큼 민 그림. 빈 곳은 어두운 배경이다 */
async function moved(dy: number, scale = 1) {
  const [frame] = await deviceFrames(FILE, [[0, 0]]);
  const [w, h] = [Math.round(WIDTH * scale), Math.round(HEIGHT * scale)];
  const raw = { width: WIDTH, height: HEIGHT, channels: 4 as const };
  const margin = 100;
  const input = await sharp(Buffer.from(frame!.data), { raw })
    .resize(w, h, { fit: 'fill' })
    .png()
    .toBuffer();
  const board = await sharp({
    create: {
      width: WIDTH + 2 * margin,
      height: HEIGHT + 2 * margin,
      channels: 3,
      background: '#665',
    },
  })
    .composite([
      {
        input,
        left: margin + Math.round((WIDTH - w) / 2),
        top: margin + dy + Math.round((HEIGHT - h) / 2),
      },
    ])
    .png()
    .toBuffer();
  const data = await sharp(board)
    .extract({ left: margin, top: margin, width: WIDTH, height: HEIGHT })
    .ensureAlpha()
    .raw()
    .toBuffer();
  return { width: WIDTH, height: HEIGHT, data: new Uint8ClampedArray(data) };
}

describe.each([
  ['기본', loadScreenProfiles()],
  ['폰까지', mergeProfiles(loadScreenProfiles(), loadPhoneProfiles())],
])('선택지 효과 창(D469), 프로필 %s', (_, profiles) => {
  const kindOf = async (dy: number, scale?: number) => {
    const a = createFrameAnalyzer({
      matcher: { match: async () => ({ groups: [], scale: 1, keypoints: 0 }), dispose() {} },
      templates: async () => [],
    });
    return (await a.ingest(await moved(dy, scale), { profiles, occlusions: [BUBBLE] })).kind;
  };
  it('멈춘 창', async () => {
    expect(await kindOf(0)).toBe('other');
  });
  it.each([-24, -20, -16, -12, -8, -4, 4, 8, 12, 16, 20, 24])('%ipx 밀린 창', async (dy) => {
    expect(await kindOf(dy)).toBe('other');
  });
  it.each([0.92, 0.94, 0.96, 0.98, 1.02, 1.04])('%f배 크기의 창', async (scale) => {
    expect(await kindOf(0, scale)).toBe('other');
  });
});
