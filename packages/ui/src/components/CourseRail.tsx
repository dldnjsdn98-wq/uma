import type { ColorToken } from '../tokens/index.ts';
import { useWidth } from './useWidth.ts';

export type RailSegmentKind = 'straight' | 'corner' | 'uphill' | 'downhill';

export interface RailSegment {
  from: number;
  to: number;
  kind?: RailSegmentKind;
  label?: string;
  /** 칸이 좁을 때 쓸 짧은 글자("3코너" → "3", "1~2코너" → "1~2"). 없으면 label의 숫자와 ~만 쓴다 */
  short?: string;
}

/** 오르막·내리막 구간: 코너·직선 띠 바로 위 얇은 띠로 겹쳐 그린다 */
export interface RailSlope {
  from: number;
  to: number;
  kind: 'uphill' | 'downhill';
}

export interface RailRange {
  from: number;
  to: number;
  label?: string;
  /** accent: 스킬 발동 구간 등, danger: 잔액 부족 구간 등 */
  tone?: 'accent' | 'danger';
}

export interface RailMarker {
  at: number;
  label: string;
  /** accent: 목표 레이스·종반 시작 같은 핵심 표지 */
  tone?: 'ink' | 'accent';
}

export interface CourseRailProps {
  /** 끝 값(거리 m, 턴 수, 날짜 순번 등) */
  length: number;
  start?: number;
  /** 눈금 간격(거리는 200m) */
  step?: number;
  /** 끝이 눈금 간격과 맞지 않아도 끝에 눈금과 글자를 넣는다(결승 거리, 2500m 등). 기본 false */
  endTick?: boolean;
  /** 눈금 글자: 기본 숫자 그대로. 거리면 `(v) => \`${v}m\`` */
  format?: (v: number) => string;
  /** 아래 띠: 코너·직선·오르막, 또는 주니어·클래식·시니어 구간 */
  segments?: readonly RailSegment[];
  /** 레일 위 막대: 스킬 발동 구간, 잔액 부족 구간 */
  ranges?: readonly RailRange[];
  /**
   * 깃발 표지: 종반 시작, 목표 레이스, 픽업. 글자가 겹치면 강조(accent) 표지 글자를 먼저 두고
   * 나머지는 깃발만 남긴다(가리키면 이름이 보인다).
   */
  markers?: readonly RailMarker[];
  /** 오르막·내리막 구간(segments와 같은 거리에 겹쳐도 된다) */
  slopes?: readonly RailSlope[];
  /** 지금 위치(육성 진행의 현재 턴 등) */
  current?: number;
  /** 스크린리더용 요약(필수) */
  label: string;
  /** 레일 선 굵기(px). 기본: 토큰 `rail-line-width` */
  lineWidth?: number;
  /** 레일 선 색(토큰 이름). 기본: 토큰 `rail-line` */
  lineColor?: ColorToken;
  /** 큰 눈금 기둥 길이(px). 기본 6 */
  tickHeight?: number;
  /** 눈금 글자 사이 최소 간격(px). 좁으면 글자를 건너뛴다. 기본 56 */
  minLabelSpacing?: number;
}

const PX = 28;
const Y_FLAG = 34;
const Y_RANGE = 44;
const Y_RAIL = 66;
const Y_SEG = 80;
const Y_SLOPE = Y_SEG - 7;
/** 깃발 글자 폭 어림(12px 글꼴): 한글·영문 모두 글자당 약 12px + 깃발 머리 */
const markerLabelWidth = (label: string) => 12 + [...label].length * 12;

/** 겹치지 않게 보일 깃발 글자 고르기(강조 먼저, 그다음 왼쪽부터). 순수, 테스트용 export */
export function visibleMarkerLabels(
  markers: readonly { x: number; label: string; accent: boolean }[],
  gap = 8,
): Set<number> {
  const order = markers
    .map((m, i) => ({ ...m, i }))
    .sort((a, b) => Number(b.accent) - Number(a.accent) || a.x - b.x);
  const taken: [number, number][] = [];
  const shown = new Set<number>();
  for (const m of order) {
    const a = m.x;
    const b = m.x + markerLabelWidth(m.label);
    // 다른 글자와 겹치거나, 글자 자리에 다른 깃발(기둥·머리)이 서 있으면 숨긴다.
    // 강조 표지 글자는 깃발이 있어도 둔다(목표 레이스 이름은 늘 보이게)
    const flagInside = !m.accent && markers.some((o, j) => j !== m.i && o.x > a - 2 && o.x < b + 2);
    if (flagInside || taken.some(([l, r]) => a < r + gap && l < b + gap)) continue;
    taken.push([a, b]);
    shown.add(m.i);
  }
  return shown;
}

/** 눈금 글자 폭 어림(11px 글꼴, 실제보다 조금 넉넉히): 숫자·영문 8px, 한글 12px */
const tickLabelWidth = (label: string) =>
  [...label].reduce((w, c) => w + (c.charCodeAt(0) < 128 ? 8 : 12), 0);

/**
 * 보일 눈금 글자 고르기. every칸마다 하나씩 두되, 끝 글자(keepLast)를 먼저 두고 겹치는 이웃은 뺀다.
 */
function visibleTickLabels(
  ticks: readonly { x: number; label: string }[],
  every: number,
  keepLast: boolean,
  gap = 4,
): Set<number> {
  const last = ticks.length - 1;
  const order = ticks.map((_, i) => i).filter((i) => i % every === 0 && !(keepLast && i === last));
  if (keepLast) order.unshift(last);
  const taken: [number, number][] = [];
  const shown = new Set<number>();
  for (const i of order) {
    const { x, label } = ticks[i]!;
    const half = tickLabelWidth(label) / 2;
    if (taken.some(([l, r]) => x - half < r + gap && l < x + half + gap)) continue;
    taken.push([x - half, x + half]);
    shown.add(i);
  }
  return shown;
}

/** 좁은 칸에 쓸 짧은 글자: short, 없으면 label 속 숫자 */
const shortOf = (s: RailSegment) => s.short ?? s.label?.replace(/[^0-9~]/g, '') ?? '';

/** 값 → 가로 위치(px) */
type Scale = (v: number) => number;

/** 아래 띠(코너·직선·시기). 칸이 좁으면 짧은 글자를, 더 좁으면 글자 없이 */
function Segments({ segments, x }: { segments: readonly RailSegment[]; x: Scale }) {
  return (
    <>
      {segments.map((s, i) => {
        const w = x(s.to) - x(s.from);
        const text = w > 44 ? s.label : w > 14 ? shortOf(s) : '';
        return (
          <g key={`s${i}`}>
            <rect
              class={`uma-rail__seg${s.kind && s.kind !== 'straight' ? ` uma-rail__seg--${s.kind}` : ''}`}
              x={x(s.from)}
              y={Y_SEG}
              width={Math.max(0, w - 2)}
              height={18}
              rx={3}
            />
            {s.label && text && (
              <text
                class="uma-rail__seg-label"
                x={(x(s.from) + x(s.to)) / 2}
                y={Y_SEG + 13}
                text-anchor="middle"
              >
                {text}
              </text>
            )}
            {s.label && <title>{s.label}</title>}
          </g>
        );
      })}
    </>
  );
}

/** 오르막·내리막: 띠 위 얇은 줄 */
function Slopes({ slopes, x }: { slopes: readonly RailSlope[]; x: Scale }) {
  return (
    <>
      {slopes.map((s, i) => (
        <rect
          key={`sl${i}`}
          class={`uma-rail__slope uma-rail__slope--${s.kind}`}
          x={x(s.from)}
          y={Y_SLOPE}
          width={Math.max(2, x(s.to) - x(s.from) - 2)}
          height={5}
          rx={2}
        >
          <title>{s.kind === 'uphill' ? '오르막' : '내리막'}</title>
        </rect>
      ))}
    </>
  );
}

/** 레일 위 막대(발동 구간 등) */
function Ranges({ ranges, x }: { ranges: readonly RailRange[]; x: Scale }) {
  return (
    <>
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
    </>
  );
}

/** 깃발 표지. 겹치는 글자는 숨기고 깃발만 남긴다 */
function Markers({ markers, x }: { markers: readonly RailMarker[]; x: Scale }) {
  const shown = visibleMarkerLabels(
    markers.map((m) => ({ x: x(m.at), label: m.label, accent: m.tone === 'accent' })),
  );
  return (
    <>
      {markers.map((m, i) => (
        <g key={`m${i}`} class={m.tone === 'accent' ? 'uma-rail__marker--accent' : undefined}>
          <line
            class="uma-rail__marker"
            x1={x(m.at)}
            x2={x(m.at)}
            y1={Y_FLAG - 14}
            y2={Y_RAIL - 6}
          />
          <path class="uma-rail__marker-head" d={`M${x(m.at)},${Y_FLAG - 14} l9,4 l-9,4 z`} />
          {shown.has(i) && (
            <text class="uma-rail__marker-label" x={x(m.at) + 12} y={Y_FLAG - 7}>
              {m.label}
            </text>
          )}
          <title>{m.label}</title>
        </g>
      ))}
    </>
  );
}

/**
 * 코스 레일(대표 요소, docs/05 5.4): 경기장 레일처럼 가로선 위에 거리 표지를 둔 띠.
 * 시간·거리가 있는 정보(코스 분석, 육성 진행, 미래시 타임라인)는 모두 이 형태로 보여 준다.
 */
export function CourseRail({
  length,
  start = 0,
  step = 200,
  endTick = false,
  format = (v) => String(v),
  segments = [],
  ranges = [],
  markers = [],
  slopes = [],
  current,
  label,
  lineWidth,
  lineColor,
  tickHeight = 6,
  minLabelSpacing = 56,
}: CourseRailProps) {
  const [ref, W] = useWidth<HTMLDivElement>(1000);
  const span = Math.max(1, length - start);
  const x = (v: number) =>
    PX + ((Math.min(length, Math.max(start, v)) - start) / span) * (W - 2 * PX);
  const ticks: number[] = [];
  for (let v = start; v <= length + 1e-9; v += step) ticks.push(v);
  // 글자 하나에 약 56px: 좁으면 눈금 글자를 건너뛴다
  const maxLabels = Math.max(2, Math.floor((W - 2 * PX) / minLabelSpacing));
  const labelEvery = Math.max(1, Math.ceil(ticks.length / maxLabels));
  if (endTick && ticks.at(-1) !== length) ticks.push(length);
  const shownTicks = visibleTickLabels(
    ticks.map((t) => ({ x: x(t), label: format(t) })),
    labelEvery,
    ticks.at(-1) === length,
  );
  const hasSeg = segments.length > 0 || slopes.length > 0;
  const yTickLabel = hasSeg ? Y_SEG + 32 : Y_RAIL + 22;
  const height = yTickLabel + 8;

  return (
    <div
      ref={ref}
      style={{
        width: '100%',
        ...(lineWidth !== undefined ? { '--uma-rail-width': `${lineWidth}px` } : {}),
        ...(lineColor ? { '--uma-rail-color': `var(--uma-${lineColor})` } : {}),
      }}
    >
      <svg
        class="uma-rail"
        viewBox={`0 0 ${W} ${height}`}
        width={W}
        height={height}
        role="img"
        aria-label={label}
      >
        <Segments segments={segments} x={x} />
        <Slopes slopes={slopes} x={x} />
        <Ranges ranges={ranges} x={x} />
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
          const major = shownTicks.has(i);
          return (
            <g key={`t${t}`}>
              <line
                class={`uma-rail__post${major ? ' uma-rail__post--major' : ''}`}
                x1={x(t)}
                x2={x(t)}
                y1={Y_RAIL - 6}
                y2={major ? Y_RAIL + tickHeight : Y_RAIL}
              />
              {major && (
                <text class="uma-rail__tick-label" x={x(t)} y={yTickLabel} text-anchor="middle">
                  {format(t)}
                </text>
              )}
            </g>
          );
        })}
        <Markers markers={markers} x={x} />
        {current !== undefined && (
          <circle class="uma-rail__current" cx={x(current)} cy={Y_RAIL - 3} r={6} />
        )}
      </svg>
    </div>
  );
}
