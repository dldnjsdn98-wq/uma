import { describe, expect, it } from 'vitest';
import type { CandidateGroup } from './group.ts';
import { projectBox } from './orb.ts';
import { PHOTO_LIMIT_BREAK, photoCardRects, readPhotoLimitBreaks } from './photo-limit-break.ts';

const W = 120;
const H = 160;
/** 5열 2줄 카드 격자(카드 W×H, 간격 20) */
const cell = (c: number, r: number) => ({ x: 20 + c * (W + 20), y: 20 + r * (H + 20) });
function group(
  c: number,
  r: number,
  box?: { x: number; y: number; width: number; height: number },
): CandidateGroup {
  const p = cell(c, r);
  const b = box ?? { x: p.x, y: p.y, width: W, height: H };
  return {
    x: p.x + W / 2,
    y: p.y + H / 2,
    hits: [{ id: `${c}${r}`, count: 20, ratio: 0.6, x: p.x + W / 2, y: p.y + H / 2, box: b }],
  };
}

describe('photoCardRects(격자 보정)', () => {
  it('어긋난 사각형은 같은 줄·열의 정상 사각형으로 맞춘다', () => {
    const gs = [0, 1, 2, 3, 4].map((c) => group(c, 0));
    // 크게 어긋난(뒤틀린) 사각형
    gs.push(group(2, 1, { x: 0, y: 0, width: 600, height: 900 }));
    // 크기는 맞지만 살짝 밀린 사각형
    gs.push(group(3, 1, { x: cell(3, 1).x + 6, y: cell(3, 1).y + 4, width: W, height: H }));
    const r = photoCardRects(gs);
    // 2번 열 = 위 줄 정상 사각형 위치, 2번째 줄 높이 = 그 줄의 정상 사각형(4px 밀린 것) 하나
    expect(r[5]).toEqual({ x: cell(2, 1).x, y: cell(2, 1).y + 4, width: W, height: H });
    // 열은 위 줄의 정상 사각형과 함께 중앙값(밀린 6px 중 일부만 남는다)
    expect(Math.abs(r[6]!.x - cell(3, 1).x)).toBeLessThanOrEqual(3);
  });
  it('정상 사각형이 3개 미만이면 읽지 않는다', () => {
    expect(photoCardRects([group(0, 0), group(1, 0)])).toEqual([null, null]);
  });
});

describe('readPhotoLimitBreaks', () => {
  it('마름모 자리의 켜짐·꺼짐 색으로 돌파를 센다', () => {
    const iw = 20 + 5 * (W + 20);
    const ih = 20 + 2 * (H + 20);
    const data = new Uint8ClampedArray(iw * ih * 4).fill(255);
    const paint = (x: number, y: number, rgb: readonly number[]) => {
      const r = Math.round(PHOTO_LIMIT_BREAK.radius * W) + 2;
      for (let yy = Math.round(y - r); yy <= y + r; yy++)
        for (let xx = Math.round(x - r); xx <= x + r; xx++) {
          const o = (yy * iw + xx) * 4;
          data[o] = rgb[0]!;
          data[o + 1] = rgb[1]!;
          data[o + 2] = rgb[2]!;
        }
    };
    const want = [0, 1, 2, 3, 4];
    const gs = want.map((lb, c) => {
      const p = cell(c, 0);
      for (let i = 0; i < 4; i++)
        paint(
          p.x + (PHOTO_LIMIT_BREAK.first[0] + i * PHOTO_LIMIT_BREAK.step) * W,
          p.y + PHOTO_LIMIT_BREAK.first[1] * H,
          i < lb ? [95, 212, 222] : [192, 202, 208],
        );
      return group(c, 0);
    });
    expect(readPhotoLimitBreaks({ width: iw, height: ih, data }, gs)).toEqual(want);
  });
});

describe('projectBox', () => {
  it('homography로 템플릿 네 모서리를 옮긴 사각형, 원근이 무너지면 null', () => {
    // 2배 + (10, 20) 평행 이동
    expect(projectBox([2, 0, 10, 0, 2, 20, 0, 0, 1], 300, 400)).toEqual({
      x: 10,
      y: 20,
      width: 600,
      height: 800,
    });
    // 가로만 3배(비율이 템플릿과 크게 다름)
    expect(projectBox([3, 0, 0, 0, 1, 0, 0, 0, 1], 300, 400)).toBeNull();
  });
});
