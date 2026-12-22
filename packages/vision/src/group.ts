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

/**
 * inlier 수 내림차순으로 보면서, 기존 묶음 대표와 radius 미만이면 그 묶음의 대안으로 넣는다(현행 규칙).
 * 동점은 입력 순서를 유지한다(안정 정렬).
 */
export function groupByPosition(hits: readonly MatchHit[], radius: number): CandidateGroup[] {
  const sorted = [...hits].sort((a, b) => b.count - a.count);
  const groups: CandidateGroup[] = [];
  for (const h of sorted) {
    const g = groups.find((g) => Math.hypot(g.x - h.x, g.y - h.y) < radius);
    if (g) g.hits.push(h);
    else groups.push({ x: h.x, y: h.y, hits: [h] });
  }
  return groups;
}
