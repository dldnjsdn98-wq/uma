import { describe, expect, it } from 'vitest';
import { planStitch, sampleScreen, stitch, toGray, type ScreenSample } from '@uma/vision';
import { receiptScreens } from '../../../fixtures/vision/synth.mjs';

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
