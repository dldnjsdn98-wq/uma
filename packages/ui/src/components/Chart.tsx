import { color } from '../tokens/index.ts';
import { useWidth } from './useWidth.ts';

export interface ChartSeries {
  name: string;
  data: readonly number[];
  /** 토큰 색. 기본: 잉크 → 황동 → 흐림 순 */
  color?: string;
}

export interface ChartProps {
  type?: 'line' | 'bar';
  series: readonly ChartSeries[];
  /** x축 이름(데이터 개수와 같게) */
  labels: readonly string[];
  /** 스크린리더용 요약(필수): '쥬얼 잔액 추이, 12월 최저 1,200' */
  label: string;
  height?: number;
  format?: (v: number) => string;
  /** 기준선(예: 목표값). 황동 점선 */
  baseline?: { value: number; label?: string };
}

const DEFAULT_COLORS = [color.text, color.accent, color.textMuted];
const PAD = { top: 12, right: 12, bottom: 24, left: 44 };

/** 보기 좋은 눈금 간격 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) max = min + 1;
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

/** 가벼운 선·막대 그래프(미래시 잔액, 육성 스탯 등). 색은 토큰만 쓴다. */
export function Chart({
  type = 'line',
  series,
  labels,
  label,
  height = 180,
  format = (v) => v.toLocaleString('ko-KR'),
  baseline,
}: ChartProps) {
  const [ref, W] = useWidth<HTMLElement>(600);
  const values = series.flatMap((s) => s.data).concat(baseline ? [baseline.value] : []);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(...values, 1));
  const yMin = ticks[0]!;
  const yMax = ticks[ticks.length - 1]!;
  // 세로축의 긴 수(200,000)가 그래프 왼쪽 밖으로 나가지 않게 자리를 넓힌다(12px 숫자 하나 = 7.5px쯤)
  const left = Math.max(PAD.left, 8 + 7.5 * Math.max(...ticks.map((t) => format(t).length)));
  const innerW = W - left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const n = Math.max(1, labels.length);
  const band = innerW / n;
  const x = (i: number) => left + band * i + band / 2;
  const y = (v: number) => PAD.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 56))));
  const barW = Math.min(28, (band * 0.7) / series.length);

  return (
    <figure ref={ref} style={{ margin: 0 }}>
      <svg
        class="uma-chart"
        viewBox={`0 0 ${W} ${height}`}
        width={W}
        height={height}
        role="img"
        aria-label={label}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line class="uma-chart__grid" x1={left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text
              class="uma-chart__axis"
              x={left - 8}
              y={y(t)}
              text-anchor="end"
              dominant-baseline="middle"
            >
              {format(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % labelEvery === 0 ? (
            <text key={i} class="uma-chart__axis" x={x(i)} y={height - 6} text-anchor="middle">
              {l}
            </text>
          ) : null,
        )}
        {baseline && (
          <g>
            <line
              x1={left}
              x2={W - PAD.right}
              y1={y(baseline.value)}
              y2={y(baseline.value)}
              stroke={color.accent}
              stroke-dasharray="4 4"
            />
            {baseline.label && (
              <text
                class="uma-chart__axis"
                x={W - PAD.right}
                y={y(baseline.value) - 6}
                text-anchor="end"
              >
                {baseline.label}
              </text>
            )}
          </g>
        )}
        {series.map((s, si) => {
          const c = s.color ?? DEFAULT_COLORS[si % DEFAULT_COLORS.length]!;
          if (type === 'bar') {
            return (
              <g key={s.name} fill={c}>
                {s.data.map((v, i) => {
                  const bx = x(i) - (barW * series.length) / 2 + barW * si;
                  const top = y(Math.max(0, v));
                  return (
                    <rect
                      key={i}
                      x={bx}
                      y={top}
                      width={barW - 2}
                      height={Math.abs(y(v) - y(0))}
                      rx={2}
                    />
                  );
                })}
              </g>
            );
          }
          const d = s.data
            .map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
            .join('');
          return <path key={s.name} class="uma-chart__line" d={d} stroke={c} />;
        })}
      </svg>
      {series.length > 1 && (
        <figcaption class="uma-chart__legend">
          {series.map((s, si) => (
            <span key={s.name}>
              <i style={{ background: s.color ?? DEFAULT_COLORS[si % DEFAULT_COLORS.length] }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
