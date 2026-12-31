import { describe, expect, it } from 'vitest';
import type { Rect } from '@uma/vision';
import type { RecognizerContext } from '../registry.ts';
import { alignRowsToBottomEdge } from './row-align.ts';

/** 카드 높이 100, 줄 사이 빈 곳 15. 첫 줄 카드의 아래 테두리는 y=100, 다음 줄의 위 테두리는 y=115 */
const TH = 100;
function screen(topEdge: number, { border = 120, picture = [60, 180] } = {}) {
  const [width, height] = [200, 240];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const paint = (y: number, v: number) => {
    for (let x = 0; x < width; x++) data.set([v, v, v], (y * width + x) * 4);
  };
  for (let y = 0; y < 98; y++) paint(y, 200);
  // 아래 테두리
  for (const y of [98, 99, 100]) paint(y, border);
  // 다음 줄: 위 테두리 밑은 그림이라 경계가 많다
  for (const y of [115, 116]) paint(y, topEdge);
  for (let y = 117; y < height; y++) paint(y, picture[y % 4 < 2 ? 0 : 1]!);
  return { width, height, data };
}
async function shifted(
  topEdge: number,
  startY: number,
  listBottom: number,
  look?: { border: number; picture: number[] },
) {
  const img = screen(topEdge, look);
  const analyzer = {
    crop: async (_id: number, r: Rect) => {
      const out = new Uint8ClampedArray(r.width * r.height * 4);
      for (let y = 0; y < r.height; y++) {
        const from = ((r.y + y) * img.width + r.x) * 4;
        out.set(img.data.subarray(from, from + r.width * 4), y * r.width * 4);
      }
      return { width: r.width, height: r.height, data: out };
    },
  };
  const arts: Rect[] = [{ x: 20, y: startY, width: 80, height: TH }];
  const list = { x: 0, y: 0, width: 200, height: listBottom };
  await alignRowsToBottomEdge({ analyzer } as unknown as RecognizerContext, 1, arts, TH, list);
  return arts[0]!.y;
}

describe('줄 맞춤', () => {
  it('목록 끝에 잘려 밑을 다 볼 수 없는 경계보다, 밑이 빈 것을 확인한 경계를 고른다(리뷰 1-B4)', async () => {
    // 대조가 7px 낮게 잡았다. 다음 줄의 위 테두리가 카드 아래 테두리보다 진하다
    const whole = await shifted(20, 7, 240);
    expect(Math.abs(whole)).toBeLessThanOrEqual(2);
    expect(await shifted(20, 7, 119)).toBe(whole);
  });

  it('밑이 반쯤만 보이면 보인 만큼으로 견준다: 안 보인 줄을 빈 곳으로 세지 않는다(D432)', async () => {
    // 카드의 아래 테두리는 옅고, 다음 줄은 위 테두리가 진한데 그 밑 그림이 옅다
    const faint = { border: 200, picture: [200, 230] };
    expect(Math.abs(await shifted(150, 7, 240, faint))).toBeLessThanOrEqual(2);
    for (const bottom of [124, 125, 126, 127])
      expect(Math.abs(await shifted(150, 7, bottom, faint)), `${bottom}`).toBeLessThanOrEqual(2);
  });

  it('마지막 줄처럼 밑이 거의 안 보여도 다른 후보가 없으면 그 경계를 쓴다', async () => {
    expect(Math.abs(await shifted(20, 4, 114))).toBeLessThanOrEqual(2);
  });
});
