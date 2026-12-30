/**
 * 육성 메인의 단추와 그 이름의 자리(D393). 읽는 자리가 아니라, 버블 옆 한 줄이 가리지 않게 되도록 피할 자리다. 단추와 이름을 따로
 * 내어, 이름은 두 번 세어진다: 단추를 다 피할 수 없으면 이름이라도 피한다.
 * 단위는 게임 열 폭. x는 열 왼쪽에서, up은 화면 아래 끝에서 위로(태블릿, 접은 폴드, 펼친 폴드가 같다)
 */
import { colorDistance, type Rect } from '@uma/vision';
import type { AnalyzedFrame, RecognizerContext } from '../registry.ts';
import { covered, gameColumn } from './training-region.ts';

type Span = readonly [from: number, to: number];
interface MainLayout {
  /** 단추 아래쪽 색 띠에서 글자가 없는 자리와 그 색 */
  marks: readonly { x: number; up: number; color: readonly [number, number, number] }[];
  /** 단추 줄과 이름 줄: 아래와 위(up), 하나마다의 왼쪽과 오른쪽(x) */
  rows: readonly { up: Span; items: readonly Span[] }[];
}
const GREEN = [125, 202, 38] as const;
const CYAN = [39, 191, 213] as const;
const LAYOUTS: readonly MainLayout[] = [
  {
    marks: [
      { x: 0.085, up: 0.355, color: GREEN },
      { x: 0.755, up: 0.355, color: CYAN },
      { x: 0.31, up: 0.165, color: [252, 175, 13] },
    ],
    rows: [
      // 휴식, 트레이닝(/섬 특훈), 스킬
      {
        up: [0.325, 0.475],
        items: [
          [0.043, 0.287],
          [0.31, 0.69],
          [0.713, 0.957],
        ],
      },
      {
        up: [0.338, 0.39],
        items: [
          [0.124, 0.208],
          [0.355, 0.65],
          [0.795, 0.878],
        ],
      },
      // 양호실, 외출, 트레센섬, 레이스
      {
        up: [0.132, 0.285],
        items: [
          [0.05, 0.263],
          [0.278, 0.492],
          [0.508, 0.722],
          [0.737, 0.95],
        ],
      },
      {
        up: [0.146, 0.197],
        items: [
          [0.096, 0.217],
          [0.344, 0.428],
          [0.537, 0.694],
          [0.783, 0.905],
        ],
      },
    ],
  },
  // 레이스만 할 수 있는 날: 스킬, 레이스, 트레센섬
  {
    marks: [
      { x: 0.085, up: 0.232, color: CYAN },
      { x: 0.738, up: 0.232, color: [217, 109, 44] },
    ],
    rows: [
      {
        up: [0.198, 0.35],
        items: [
          [0.047, 0.292],
          [0.308, 0.69],
          [0.712, 0.955],
        ],
      },
      {
        up: [0.205, 0.262],
        items: [
          [0.13, 0.213],
          [0.439, 0.563],
          [0.756, 0.911],
        ],
      },
    ],
  },
];
const MARK_SIZE = 0.012;
const MARK_TOLERANCE = 40;

/**
 * 지금 메인의 단추 배치를 프레임마다 이어서 본다. 모르는 배치면 빈 목록이다. 색을 보는 자리가 덮였으면 앞에서 안 배치를 둔다:
 * 피하라고 낸 자리로 온 한 줄이 그 자리를 덮는다고 배치를 잊으면, 한 줄이 두 자리를 오간다
 */
export function createMainButtons() {
  let known: MainLayout | null = null;
  return async (
    frame: AnalyzedFrame,
    ctx: RecognizerContext,
    /** 육성 메인인지. 훈련 메뉴로 들어가면 잊는다 */
    main: boolean,
  ): Promise<Rect[]> => {
    if (!main || frame.kindChanged) known = null;
    if (!main) return [];
    const { area, id } = frame.info;
    const { x: left, width: unit } = gameColumn(area);
    const bottom = area.y + area.height;
    let hidden = false;
    let found: MainLayout | null = null;
    for (const layout of LAYOUTS) {
      let fits = true;
      for (const { x, up, color } of layout.marks) {
        const size = MARK_SIZE * unit;
        const at: Rect = {
          x: left + x * unit - size / 2,
          y: bottom - up * unit - size / 2,
          width: size,
          height: size,
        };
        if (covered(frame, at, 0)) {
          hidden = true;
          fits = false;
          break;
        }
        const { data } = await ctx.analyzer.crop(id, at, 4096);
        const mean = [0, 1, 2].map((c) => {
          let sum = 0;
          for (let i = c; i < data.length; i += 4) sum += data[i]!;
          return (sum * 4) / data.length;
        });
        fits = colorDistance(mean, color) <= MARK_TOLERANCE;
        if (!fits) break;
      }
      if (fits) found = layout;
    }
    if (found || !hidden) known = found;
    return (known?.rows ?? []).flatMap(({ up: [low, high], items }) =>
      items.map(([from, to]) => ({
        x: left + from * unit,
        y: bottom - high * unit,
        width: (to - from) * unit,
        height: (high - low) * unit,
      })),
    );
  };
}
