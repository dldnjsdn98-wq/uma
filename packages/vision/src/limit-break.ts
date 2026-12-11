/**
 * 서포트 카드 돌파 표시 읽기(CAP-04): 카드 그림 기준 정해진 자리의 마름모 n개를 색으로 켜짐/꺼짐 판정한다.
 * 켜진 것이 앞에서부터 이어져야 한다(켜짐·꺼짐·켜짐 같은 모양이면 못 읽음 → null).
 */
import type { LimitBreakSpec } from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';
import { colorDistance, regionStats } from './screen.ts';

export type LimitBreakValue = 0 | 1 | 2 | 3 | 4 | null;

export interface LimitBreakRead {
  value: LimitBreakValue;
  /** 마름모별: true 켜짐, false 꺼짐, null 모름 */
  marks: (boolean | null)[];
  /** 마름모별 표본 평균색(진단 로그용 숫자, 그림 밖이면 null) */
  means?: ([number, number, number] | null)[];
}

export function readLimitBreak(img: RgbaImage, art: Rect, spec: LimitBreakSpec): LimitBreakRead {
  const count = spec.count ?? 4;
  const tol = spec.tolerance ?? 60;
  const r = Math.max(1, Math.round(spec.radius * art.width));
  const marks: (boolean | null)[] = [];
  const means: ([number, number, number] | null)[] = [];
  for (let i = 0; i < count; i++) {
    const cx = art.x + (spec.first[0] + i * spec.step) * art.width;
    const cy = art.y + spec.first[1] * art.height;
    if (cx - r < 0 || cy - r < 0 || cx + r > img.width || cy + r > img.height) {
      marks.push(null);
      means.push(null);
      continue;
    }
    const { mean } = regionStats(img, { x: cx - r, y: cy - r, width: r * 2, height: r * 2 });
    means.push([Math.round(mean[0]!), Math.round(mean[1]!), Math.round(mean[2]!)]);
    const dLit = Math.min(...spec.lit.map((c) => colorDistance(mean, c)));
    const dUnlit = Math.min(...spec.unlit.map((c) => colorDistance(mean, c)));
    if (dLit <= tol && dLit < dUnlit) marks.push(true);
    else if (dUnlit <= tol) marks.push(false);
    else marks.push(null);
  }
  return { value: limitBreakFromMarks(marks), marks, means };
}

/** 켜짐이 앞에서부터 이어지고 모르는 것이 없을 때만 개수(0~4) */
export function limitBreakFromMarks(marks: readonly (boolean | null)[]): LimitBreakValue {
  if (marks.some((m) => m === null)) return null;
  const lit = marks.filter(Boolean).length;
  for (let i = 0; i < marks.length; i++) if (marks[i] !== i < lit) return null;
  return lit > 4 ? null : (lit as 0 | 1 | 2 | 3 | 4);
}

/**
 * 위치가 조금 어긋나도 읽는다: 기준 자리에서 가로·세로 ±slack(그림 크기 비율) 안을 표본 반경 간격으로 옮겨 가며
 * 가장 많이 판정된 읽기를 고른다(같으면 기준에 가까운 쪽). 대조 결과 좌표가 그림 중심과 조금 다를 때 쓴다.
 */
export function readLimitBreakNear(
  img: RgbaImage,
  art: Rect,
  spec: LimitBreakSpec,
  slack = 0.06,
): LimitBreakRead {
  const stepX = Math.max(1, Math.round(spec.radius * art.width));
  const rangeX = Math.round(slack * art.width);
  const rangeY = Math.round(slack * art.height);
  let best: { read: LimitBreakRead; known: number; dist: number } | null = null;
  for (let dy = -rangeY; dy <= rangeY; dy += stepX)
    for (let dx = -rangeX; dx <= rangeX; dx += stepX) {
      const read = readLimitBreak(img, { ...art, x: art.x + dx, y: art.y + dy }, spec);
      const known = read.marks.filter((m) => m !== null).length + (read.value !== null ? 1 : 0);
      const dist = Math.abs(dx) + Math.abs(dy);
      if (!best || known > best.known || (known === best.known && dist < best.dist))
        best = { read, known, dist };
    }
  return best!.read;
}
