/** `CourseRail`의 가로 자리와 눈금 글자 계산(순수 함수). 그리는 일은 `CourseRail`이 한다 */

/** 레일 양 끝 여백(px). 끝 글자의 절반이 들어간다 */
export const RAIL_PAD = 28;

/** 값 → 가로 위치(px) */
export type Scale = (v: number) => number;

export function railScale(length: number, start: number, width: number): Scale {
  const span = Math.max(1, length - start);
  return (v) =>
    RAIL_PAD + ((Math.min(length, Math.max(start, v)) - start) / span) * (width - 2 * RAIL_PAD);
}

/** 눈금 글자 폭 어림(11px 글꼴, 실제보다 조금 넉넉히): 숫자·영문 8px, 한글 12px */
const labelWidth = (label: string) =>
  [...label].reduce((w, c) => w + (c.charCodeAt(0) < 128 ? 8 : 12), 0);

/** 이웃 글자 사이에 적어도 띄울 거리(px) */
const LABEL_GAP = 4;

export interface RailTick {
  at: number;
  x: number;
  label: string;
  /** 글자를 보이는 큰 눈금 */
  shown: boolean;
}

export interface RailTickOptions {
  length: number;
  start: number;
  step: number;
  /** 끝이 간격과 맞지 않아도 끝에 눈금을 넣는다 */
  endTick: boolean;
  format: (v: number) => string;
  /** 레일 전체 폭(px) */
  width: number;
  /** 눈금 글자 사이 최소 간격(px) */
  minLabelSpacing: number;
}

/**
 * 눈금의 자리와 보일 글자. 글자는 폭에 맞춰 몇 칸마다 하나씩 두되,
 * 끝 글자를 먼저 두고 겹치는 이웃은 뺀다(D118).
 */
export function railTicks(o: RailTickOptions): RailTick[] {
  const x = railScale(o.length, o.start, o.width);
  const values: number[] = [];
  for (let v = o.start; v <= o.length + 1e-9; v += o.step) values.push(v);
  const maxLabels = Math.max(2, Math.floor((o.width - 2 * RAIL_PAD) / o.minLabelSpacing));
  const every = Math.max(1, Math.ceil(values.length / maxLabels));
  if (o.endTick && values.at(-1) !== o.length) values.push(o.length);

  const ticks = values.map((at) => ({ at, x: x(at), label: o.format(at), shown: false }));
  const end = ticks.at(-1)?.at === o.length ? ticks.at(-1) : undefined;
  const regular = ticks.filter((t, i) => i % every === 0 && t !== end);
  const taken: [number, number][] = [];
  for (const t of end ? [end, ...regular] : regular) {
    const half = labelWidth(t.label) / 2;
    const [l, r] = [t.x - half, t.x + half];
    if (taken.some(([a, b]) => l < b + LABEL_GAP && a < r + LABEL_GAP)) continue;
    taken.push([l, r]);
    t.shown = true;
  }
  return ticks;
}
