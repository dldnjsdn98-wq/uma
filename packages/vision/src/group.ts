/** 템플릿 하나가 사진에서 찾은 위치 */
export interface MatchHit {
  id: string;
  /** RANSAC inlier 수("특징점 N개 일치") */
  count: number;
  /** inlier / 좋은 매치 */
  ratio: number;
  /** inlier 사진 좌표 평균(초상화 중심 추정) */
  x: number;
  y: number;
  /** 템플릿 크기를 알면: homography로 옮긴 템플릿 사각형(사진 좌표, 축 정렬) */
  box?: { x: number; y: number; width: number; height: number };
}

/** 같은 위치에서 경쟁한 후보 묶음. hits[0]이 대표(inlier 최대), 나머지는 대안 */
export interface CandidateGroup {
  x: number;
  y: number;
  hits: MatchHit[];
}

/** 묶기 전의 후보. points를 알면 같은 카드에서 겨룬 것인지 더 잘 가린다 */
export interface PlacedHit extends MatchHit {
  /** inlier의 사진 좌표(x, y를 이어 붙임) */
  points?: readonly number[];
}

/** 대표가 차지한 자리: 튄 특징점에 끌려가지 않게 양 끝을 이만큼(적어도 하나씩) 뺀다 */
const AREA_TRIM = 0.05;
/**
 * 특징점이 대표의 자리에 이만큼 들어오면 같은 카드로 본다. 실기기 프레임(원본·흐림·절반 크기·기울임·압축)에서
 * 같은 카드의 다른 의상은 63% 이상, 옆 카드는 10% 이하였다.
 */
const SAME_CARD = 0.5;

interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function areaOf(points: readonly number[] | undefined): Area | null {
  if (!points?.length) return null;
  const range = (axis: 0 | 1) => {
    const v = points.filter((_, i) => i % 2 === axis).sort((a, b) => a - b);
    const cut = Math.ceil(v.length * AREA_TRIM);
    return [v[cut]!, v[v.length - 1 - cut]!] as const;
  };
  const [left, right] = range(0);
  const [top, bottom] = range(1);
  return { left, right, top, bottom };
}

/** points 가운데 a 안에 있는 비율(0~1) */
function shareInside(points: readonly number[] | undefined, a: Area | null): number {
  if (!a || !points?.length) return 0;
  let inside = 0;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i]!;
    const y = points[i + 1]!;
    if (x >= a.left && x <= a.right && y >= a.top && y <= a.bottom) inside++;
  }
  return inside / (points.length / 2);
}

/**
 * inlier 수 내림차순으로 보면서, 기존 묶음 대표와 radius 미만이거나 대표와 같은 카드에서 맞은 것이면 그 묶음의
 * 대안으로 넣는다. 같은 캐릭터의 다른 의상은 얼굴 한쪽만 맞아 중심이 radius보다 멀 수 있다(D92).
 * 동점은 입력 순서를 유지한다(안정 정렬). points는 결과에 남기지 않는다.
 */
export function groupByPosition(hits: readonly PlacedHit[], radius: number): CandidateGroup[] {
  const sorted = [...hits].sort((a, b) => b.count - a.count);
  const groups: { group: CandidateGroup; area: Area | null }[] = [];
  for (const { points, ...h } of sorted) {
    const found =
      groups.find(({ group: g }) => Math.hypot(g.x - h.x, g.y - h.y) < radius) ??
      groups.find(({ area }) => shareInside(points, area) >= SAME_CARD);
    if (found) found.group.hits.push(h);
    else groups.push({ group: { x: h.x, y: h.y, hits: [h] }, area: areaOf(points) });
  }
  return groups.map((g) => g.group);
}
