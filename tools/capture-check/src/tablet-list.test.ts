/**
 * 태블릿 우마무스메 목록(APK 120, 원본 1904×3040)을 실시간 크기(720×1148)로 줄여도 온전히 보이는 25장을 모두 찾는다(D89).
 * 특징점이 모자라면 색이 옅은 하루 우라라(105201, 3줄 1칸)가 가장 먼저 빠진다. 줄이는 방식에 따라 결과가 갈려 두 가지로 본다.
 */
import path from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { loadScreenProfiles } from '@uma/capture';
import { ROOT, runFrames } from './harness.ts';

const FILE = path.join(ROOT, 'fixtures/capture/tablet/tablet_owned_uma_01.jpg');

it.each(['linear', 'lanczos3'] as const)(
  '태블릿 말 목록 720×1148(%s): 25장 모두, 하루 우라라 포함',
  async (kernel) => {
    const { data, info } = await sharp(FILE)
      .resize({ width: 720, kernel })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const img = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
    const r = await runFrames([async () => img], { profiles: loadScreenProfiles() });
    const ids = new Set(
      r.events.flatMap((e) => (e.type === 'candidate' ? [e.alternatives[0]!.id] : [])),
    );
    expect([...ids]).toContain('105201');
    expect(ids.size).toBe(25);
  },
  300_000,
);
