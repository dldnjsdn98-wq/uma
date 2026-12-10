import { describe, expect, it } from 'vitest';
import { receiptScreens } from '../../../fixtures/vision/synth.mjs';
import { toGray, type GrayImage } from './image.ts';
import {
  checkSequencePair,
  matchOverlap,
  orderScreens,
  planStitch,
  sampleScreen,
  stitch,
  type ScreenSample,
} from './stitch.ts';

function noise(seed: number, width: number, height: number): GrayImage {
  let s = seed;
  const data = Uint8Array.from({ length: width * height }, () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s >>> 24;
  });
  return { width, height, data };
}
const crop = (a: GrayImage, y: number, h = 240): GrayImage => ({
  width: a.width,
  height: h,
  data: a.data.slice(y * a.width, (y + h) * a.width),
});

describe('matchOverlap / checkSequencePair (현행 규칙)', () => {
  const a = noise(1, 160, 700);
  it('겹치는 내용의 이동량과 겹침 길이를 정확히 찾는다', () => {
    const m = checkSequencePair(crop(a, 0), crop(a, 120));
    expect(m).toMatchObject({ ok: true, shift: 120, overlap: 120 });
  });
  it('겹침 없음·다른 그림은 막는다', () => {
    expect(checkSequencePair(crop(a, 0), crop(a, 300)).ok).toBe(false);
    expect(checkSequencePair(crop(a, 0), crop(noise(77, 160, 700), 0)).ok).toBe(false);
  });
  it('반대 순서를 진단한다', () => {
    expect(checkSequencePair(crop(a, 120), crop(a, 0))).toEqual({ ok: false, reason: 'reverse' });
  });
  it('평평한 배경·반복 무늬·같은 사진은 근거가 되지 않는다', () => {
    const flat: GrayImage = { width: 160, height: 240, data: new Uint8Array(160 * 240).fill(240) };
    expect(checkSequencePair(flat, flat).ok).toBe(false);
    const row = noise(4, 160, 24).data;
    const rep: GrayImage = {
      width: 160,
      height: 240,
      data: Uint8Array.from({ length: 160 * 240 }, (_, i) => row[i % row.length]!),
    };
    expect(checkSequencePair(rep, rep).ok).toBe(false);
    const same = crop(a, 0);
    expect(checkSequencePair(same, same).ok).toBe(false);
  });
  it('폭이 다르면 거부', () => {
    expect(matchOverlap(noise(1, 100, 200), noise(1, 120, 200))).toEqual({
      ok: false,
      reason: 'width',
    });
  });
});

describe('orderScreens', () => {
  const a = noise(9, 160, 900);
  const parts = [crop(a, 0, 300), crop(a, 180, 300), crop(a, 380, 300)];
  it('모든 순열에서 순서를 되찾는다', () => {
    for (const perm of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const r = orderScreens(perm.map((i) => parts[i]!));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.order.map((i) => perm[i])).toEqual([0, 1, 2]);
    }
  });
  it('같은 사진은 빼고 기록한다', () => {
    const r = orderScreens([parts[2]!, parts[0]!, parts[1]!, parts[0]!]);
    expect(r.ok && r.duplicates).toEqual([{ index: 3, sameAs: 1 }]);
  });
  it('이어지지 않는 사진은 실패', () => {
    const r = orderScreens([parts[0]!, parts[2]!]);
    expect(r).toMatchObject({ ok: false, code: 'no-path' });
    expect(orderScreens([parts[0]!])).toMatchObject({ ok: false, code: 'too-few' });
  });
});

describe('stitch (영수증 합성)', () => {
  const fx = receiptScreens();
  const inputs = fx.screens.map((image) => ({ image, crop: fx.crop }));

  it('샘플은 폭 640, 원본 좌표를 기억한다', () => {
    const s = sampleScreen(inputs[0]!, 640) as ScreenSample;
    expect(s.width).toBe(640);
    expect(s.source).toEqual({ x: 0, y: fx.header, width: 1080, height: fx.windowHeight });
    expect(sampleScreen({ image: fx.screens[0]!, crop: { top: 49, bottom: 49 } }, 640)).toBe(
      'region-small',
    );
  });

  it('순서와 상관없이 원본 목록을 그대로 복원한다(헤더·푸터 한 번씩)', () => {
    const shuffled = [inputs[2]!, inputs[0]!, inputs[1]!];
    const r = stitch(shuffled);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.order).toEqual([1, 2, 0]);
    expect(r.preserve).toBe(true);
    expect(r.seams.map((s) => s.cut)).toEqual([500, 500]);
    expect([r.width, r.height]).toEqual([1080, fx.expectedHeight]);
    const out = toGray(r.image);
    const w = 1080;
    const first = toGray(fx.screens[0]!);
    const last = toGray(fx.screens[2]!);
    const list = toGray(fx.list);
    // 헤더 = 첫 화면, 목록 = 원본, 푸터 = 마지막 화면
    expect(out.data.subarray(0, fx.header * w)).toEqual(first.data.subarray(0, fx.header * w));
    const listEnd = fx.header + fx.offsets.at(-1)! + fx.windowHeight;
    expect(out.data.subarray(fx.header * w, listEnd * w)).toEqual(
      list.data.subarray(0, (listEnd - fx.header) * w),
    );
    const footerFrom = (fx.header + fx.windowHeight) * w;
    expect(out.data.subarray(listEnd * w)).toEqual(last.data.subarray(footerFrom));
    expect(r.resultCrop.top).toBeCloseTo((fx.header / fx.expectedHeight) * 100, 6);
  });

  it('겹치지 않는 사진은 실패 코드와 사진 번호를 돌려준다', () => {
    const far = receiptScreens({ offsets: [0, 1500] });
    const r = planStitch(far.screens.map((image) => ({ image, crop: far.crop })));
    expect(r).toMatchObject({ ok: false, code: 'no-path' });
  });

  it('높이 상한을 넘으면 비율대로 줄인다', () => {
    const r = planStitch(inputs, { maxHeight: 1550 });
    expect(r.ok && [r.width, r.height]).toEqual([
      Math.round((1080 * 1550) / fx.expectedHeight),
      1550,
    ]);
  });
});
