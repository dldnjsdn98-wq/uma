import type { KrJpAnchor, KrJpOffsetModel } from '@uma/schema/data';
import { dayNumber, diffDays, fromDayNumber } from '@uma/data/server-date';

export interface DatePair {
  jp: string;
  kr: string;
}

/**
 * 확정된 (일본, 한국) 출시일 쌍으로 격차 모델을 만든다(순수 함수).
 * 1) 같은 일본 날짜끼리 묶어 격차 중앙값을 쓴다(복각·예외 출시 영향 줄이기).
 * 2) 한국 날짜가 거꾸로 가는 점은 버린다(단조 증가 보장).
 * 3) 격차가 같은 연속 구간은 양 끝점만 남긴다(보간 결과는 같고 파일이 작아진다).
 * 4) 마지막 기준점 이후의 기울기는 최근 windowDays(한국 날짜 기준) 기준점으로 최소제곱 적합한다.
 */
export function fitKrJpOffset(
  pairs: readonly DatePair[],
  opts: { windowDays?: number; minRate?: number; maxRate?: number } = {},
): Pick<KrJpOffsetModel, 'method' | 'anchors' | 'extrapolation'> {
  const { windowDays = 365, minRate = 0.5, maxRate = 1.5 } = opts;
  if (pairs.length === 0) throw new Error('격차 모델을 만들 날짜 쌍이 없습니다');

  const groups = new Map<string, number[]>();
  for (const p of pairs) {
    const off = diffDays(p.kr, p.jp);
    const list = groups.get(p.jp) ?? [];
    list.push(off);
    groups.set(p.jp, list);
  }
  const points = [...groups.entries()]
    .map(([jp, offs]) => {
      const sorted = [...offs].sort((a, b) => a - b);
      const median = sorted[Math.floor((sorted.length - 1) / 2)]!;
      return { jp: dayNumber(jp), off: median, support: offs.length };
    })
    .sort((a, b) => a.jp - b.jp);

  const mono: typeof points = [];
  let maxKr = -Infinity;
  for (const p of points) {
    const kr = p.jp + p.off;
    if (kr < maxKr) continue;
    maxKr = kr;
    mono.push(p);
  }

  const kept: typeof points = [];
  for (let i = 0; i < mono.length; i++) {
    const p = mono[i]!;
    const prev = mono[i - 1];
    const next = mono[i + 1];
    const interior = prev && next && prev.off === p.off && next.off === p.off;
    if (!interior) kept.push(p);
  }
  // 제거된 내부점의 근거 수를 구간 끝점에 합친다
  const anchors: KrJpAnchor[] = kept.map((p) => ({
    jpDate: fromDayNumber(p.jp),
    krDate: fromDayNumber(p.jp + p.off),
    offsetDays: p.off,
    support: 0,
  }));
  for (const p of mono) {
    let idx = anchors.findIndex((a) => dayNumber(a.jpDate) >= p.jp);
    if (idx < 0) idx = anchors.length - 1;
    anchors[idx]!.support += p.support;
  }

  const last = mono[mono.length - 1]!;
  const lastKr = last.jp + last.off;
  const recent = mono.filter((p) => p.jp + p.off >= lastKr - windowDays);
  let rate = 1;
  if (recent.length >= 2) {
    const n = recent.length;
    const mx = recent.reduce((s, p) => s + p.jp, 0) / n;
    const my = recent.reduce((s, p) => s + p.jp + p.off, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (const p of recent) {
      sxx += (p.jp - mx) ** 2;
      sxy += (p.jp - mx) * (p.jp + p.off - my);
    }
    if (sxx > 0) rate = sxy / sxx;
  }
  rate = Math.min(maxRate, Math.max(minRate, Math.round(rate * 1000) / 1000));

  return {
    method:
      '같은 일본 출시일끼리 격차 중앙값 → 한국 날짜 단조 증가만 유지 → 같은 격차 연속 구간은 끝점만 보존. ' +
      `마지막 기준점 이후는 최근 ${windowDays}일 기준점의 최소제곱 기울기(${minRate}~${maxRate}로 제한).`,
    anchors,
    extrapolation: {
      krDaysPerJpDay: rate,
      fittedFrom: fromDayNumber(recent[0]!.jp + recent[0]!.off),
      fittedTo: fromDayNumber(lastKr),
    },
  };
}
