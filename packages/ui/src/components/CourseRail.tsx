import { useWidth } from './useWidth.ts';

export type RailSegmentKind = 'straight' | 'corner' | 'uphill' | 'downhill';

export interface RailSegment {
  from: number;
  to: number;
  kind?: RailSegmentKind;
  label?: string;
}

export interface RailRange {
  from: number;
  to: number;
  label?: string;
  /** brass: 스킬 발동 구간 등, danger: 잔액 부족 구간 등 */
  tone?: 'brass' | 'danger';
}

export interface RailMarker {
  at: number;
  label: string;
  /** brass: 목표 레이스·종반 시작 같은 핵심 표지 */
  tone?: 'ink' | 'brass';
}

export interface CourseRailProps {
  /** 끝 값(거리 m, 턴 수, 날짜 순번 등) */
  length: number;
  start?: number;
  /** 눈금 간격(거리는 200m) */
  step?: number;
  /** 눈금 글자: 기본 숫자 그대로. 거리면 `(v) => \`${v}m\`` */
  format?: (v: number) => string;
  /** 아래 띠: 코너·직선·오르막, 또는 주니어·클래식·시니어 구간 */
  segments?: readonly RailSegment[];
  /** 레일 위 막대: 스킬 발동 구간, 잔액 부족 구간 */
  ranges?: readonly RailRange[];
  /** 깃발 표지: 종반 시작, 목표 레이스, 픽업 */
  markers?: readonly RailMarker[];
  /** 지금 위치(육성 진행의 현재 턴 등) */
  current?: number;
  /** 스크린리더용 요약(필수) */
  label: string;
}

const PX = 28;
const Y_FLAG = 34;
const Y_RANGE = 44;
const Y_RAIL = 66;
const Y_SEG = 80;

/**
 * 코스 레일(대표 요소, docs/05 5.4): 경기장 레일처럼 가로선 위에 거리 표지를 둔 띠.
 * 시간·거리가 있는 정보(코스 분석, 육성 진행, 미래시 타임라인)는 모두 이 형태로 보여 준다.
 */
export function CourseRail({
  length,
  start = 0,
  step = 200,
  format = (v) => String(v),
  segments = [],
  ranges = [],
  markers = [],
  current,
  label,
}: CourseRailProps) {
  const [ref, W] = useWidth<HTMLDivElement>(1000);
  const span = Math.max(1, length - start);
  const x = (v: number) =>
    PX + ((Math.min(length, Math.max(start, v)) - start) / span) * (W - 2 * PX);
  const ticks: number[] = [];
  for (let v = start; v <= length + 1e-9; v += step) ticks.push(v);
  // 글자 하나에 약 56px: 좁으면 눈금 글자를 건너뛴다
  const maxLabels = Math.max(2, Math.floor((W - 2 * PX) / 56));
  const labelEvery = Math.max(1, Math.ceil(ticks.length / maxLabels));
  const hasSeg = segments.length > 0;
  const yTickLabel = hasSeg ? Y_SEG + 32 : Y_RAIL + 22;
  const height = yTickLabel + 8;

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg
        class="uma-rail"
        viewBox={`0 0 ${W} ${height}`}
        width={W}
        height={height}
        role="img"
        aria-label={label}
      >
        {/* 아래 띠 */}
        {segments.map((s, i) => (
          <g key={`s${i}`}>
            <rect
              class={`uma-rail__seg${s.kind && s.kind !== 'straight' ? ` uma-rail__seg--${s.kind}` : ''}`}
              x={x(s.from)}
              y={Y_SEG}
              width={Math.max(0, x(s.to) - x(s.from) - 2)}
              height={18}
              rx={3}
            />
            {s.label && x(s.to) - x(s.from) > 44 && (
              <text
                class="uma-rail__seg-label"
                x={(x(s.from) + x(s.to)) / 2}
                y={Y_SEG + 13}
                text-anchor="middle"
              >
                {s.label}
              </text>
            )}
          </g>
        ))}
        {/* 레일 위 구간 */}
        {ranges.map((r, i) => (
          <g key={`r${i}`}>
            <rect
              class={`uma-rail__range${r.tone === 'danger' ? ' uma-rail__range--danger' : ''}`}
              x={x(r.from)}
              y={Y_RANGE}
              width={Math.max(2, x(r.to) - x(r.from))}
              height={10}
              rx={2}
            />
            {r.label && (
              <text class="uma-rail__range-label" x={x(r.from)} y={Y_RANGE - 4}>
                {r.label}
              </text>
            )}
          </g>
        ))}
        {/* 레일(바깥선 + 안쪽선)과 기둥 */}
        <line class="uma-rail__line" x1={PX} x2={W - PX} y1={Y_RAIL - 6} y2={Y_RAIL - 6} />
        <line
          class="uma-rail__line uma-rail__line--inner"
          x1={PX}
          x2={W - PX}
          y1={Y_RAIL}
          y2={Y_RAIL}
        />
        {ticks.map((t, i) => {
          const major = i % labelEvery === 0 || t === length;
          return (
            <g key={`t${t}`}>
              <line
                class={`uma-rail__post${major ? ' uma-rail__post--major' : ''}`}
                x1={x(t)}
                x2={x(t)}
                y1={Y_RAIL - 6}
                y2={major ? Y_RAIL + 6 : Y_RAIL}
              />
              {major && (
                <text class="uma-rail__tick-label" x={x(t)} y={yTickLabel} text-anchor="middle">
                  {format(t)}
                </text>
              )}
            </g>
          );
        })}
        {/* 깃발 표지 */}
        {markers.map((m, i) => (
          <g key={`m${i}`} class={m.tone === 'brass' ? 'uma-rail__marker--brass' : undefined}>
            <line
              class="uma-rail__marker"
              x1={x(m.at)}
              x2={x(m.at)}
              y1={Y_FLAG - 14}
              y2={Y_RAIL - 6}
            />
            <path class="uma-rail__marker-head" d={`M${x(m.at)},${Y_FLAG - 14} l9,4 l-9,4 z`} />
            <text class="uma-rail__marker-label" x={x(m.at) + 12} y={Y_FLAG - 7}>
              {m.label}
            </text>
          </g>
        ))}
        {current !== undefined && (
          <circle class="uma-rail__current" cx={x(current)} cy={Y_RAIL - 3} r={6} />
        )}
      </svg>
    </div>
  );
}
