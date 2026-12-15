/**
 * 사진 보유 등록의 결과 검토 상태(순수 함수).
 *
 * - 결과는 사진별로 따로 보관한다. 사진을 지우면 그 사진의 결과만 사라진다(현행은 전체 초기화).
 * - 화면에는 후보 id 기준으로 중복을 뺀 목록을 보여 준다. 같은 후보를 여러 사진에서 찾았으면
 *   앞 사진의 행을 보여 주고, 그 사진을 지우면 다음 사진의 행이 대신 보인다.
 * - 선택은 후보 id 집합이다(기본은 선택 안 됨). 직접 추가한 항목은 선택된 상태로 들어간다.
 */

export interface Alternative {
  id: string;
  /** 특징점 일치 수(상세 보기에서만 표시) */
  count: number;
}

export interface ReviewRow {
  /** 행 고유 키 */
  key: string;
  /** 찾은 사진(직접 추가는 null) */
  photoId: string | null;
  /** 지금 고른 후보 */
  id: string;
  /** 같은 위치에서 경쟁한 후보(첫 번째가 대표). 직접 추가는 [] */
  alternatives: Alternative[];
  /** 사진 안 위치(입력 이미지 좌표) — 썸네일용 */
  at?: { x: number; y: number };
  /** 서포트: 사진에서 읽은 그 자리 카드의 돌파(0~4). 읽지 못했거나 직접 추가면 없음 */
  limitBreak?: 0 | 1 | 2 | 3 | 4 | null;
}

export interface ReviewState {
  /** 사진 추가 순서 */
  photos: string[];
  rows: ReviewRow[];
  selected: ReadonlySet<string>;
}

export const emptyReview = (): ReviewState => ({ photos: [], rows: [], selected: new Set() });

export interface PhotoGroup {
  x: number;
  y: number;
  hits: { id: string; count: number }[];
  /** 서포트 돌파(사진에서 읽음) */
  limitBreak?: 0 | 1 | 2 | 3 | 4 | null;
}

export function addPhoto(s: ReviewState, photoId: string): ReviewState {
  return s.photos.includes(photoId) ? s : { ...s, photos: [...s.photos, photoId] };
}

/** 사진 하나의 대조 결과를 넣는다(같은 사진의 이전 결과는 바꾼다). */
export function setPhotoResult(
  s: ReviewState,
  photoId: string,
  groups: readonly PhotoGroup[],
): ReviewState {
  const rows = s.rows.filter((r) => r.photoId !== photoId);
  groups.forEach((g, i) => {
    const alternatives = g.hits.map((h) => ({ id: h.id, count: h.count }));
    if (!alternatives.length) return;
    rows.push({
      key: `${photoId}:${i}`,
      photoId,
      id: alternatives[0]!.id,
      alternatives,
      at: { x: g.x, y: g.y },
      ...(g.limitBreak != null ? { limitBreak: g.limitBreak } : {}),
    });
  });
  return { ...addPhoto(s, photoId), rows };
}

/** 사진을 지운다: 그 사진의 결과만 없앤다. 보이지 않게 된 후보의 선택도 푼다. */
export function removePhoto(s: ReviewState, photoId: string): ReviewState {
  const next: ReviewState = {
    photos: s.photos.filter((p) => p !== photoId),
    rows: s.rows.filter((r) => r.photoId !== photoId),
    selected: s.selected,
  };
  const visible = new Set(visibleRows(next).map((r) => r.id));
  return { ...next, selected: new Set([...s.selected].filter((id) => visible.has(id))) };
}

/** 모든 사진 결과를 지운다(대조 대상을 바꿀 때). 직접 추가한 항목도 지운다. */
export function clearResults(s: ReviewState): ReviewState {
  return { ...s, rows: [], selected: new Set() };
}

const photoOrder = (s: ReviewState, r: ReviewRow) =>
  r.photoId === null ? Number.MAX_SAFE_INTEGER : s.photos.indexOf(r.photoId);

/** 화면 목록: 후보 id 기준 중복 제거(사진 순서 → 사진 안 순서, 직접 추가는 맨 뒤) */
export function visibleRows(s: ReviewState): ReviewRow[] {
  const ordered = s.rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => photoOrder(s, a.r) - photoOrder(s, b.r) || a.i - b.i)
    .map((x) => x.r);
  const seen = new Set<string>();
  return ordered.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

/** 이 후보를 찾은 사진들(직접 추가 제외) */
export function photosOf(s: ReviewState, id: string): string[] {
  return s.photos.filter((p) => s.rows.some((r) => r.photoId === p && r.id === id));
}

/** 대안 후보로 바꾼다. 선택돼 있었으면 선택도 옮긴다. */
export function chooseAlternative(s: ReviewState, key: string, id: string): ReviewState {
  const row = s.rows.find((r) => r.key === key);
  if (!row || !row.alternatives.some((a) => a.id === id) || row.id === id) return s;
  const selected = new Set(s.selected);
  if (selected.delete(row.id)) selected.add(id);
  return { ...s, rows: s.rows.map((r) => (r.key === key ? { ...r, id } : r)), selected };
}

export function toggle(s: ReviewState, id: string, on?: boolean): ReviewState {
  const selected = new Set(s.selected);
  const want = on ?? !selected.has(id);
  if (want) selected.add(id);
  else selected.delete(id);
  return { ...s, selected };
}

export function selectAll(s: ReviewState, on: boolean): ReviewState {
  return { ...s, selected: on ? new Set(visibleRows(s).map((r) => r.id)) : new Set() };
}

/** 이름 검색으로 직접 추가(이미 있으면 선택만) */
export function addManual(s: ReviewState, id: string): ReviewState {
  if (visibleRows(s).some((r) => r.id === id)) return toggle(s, id, true);
  return toggle(
    { ...s, rows: [...s.rows, { key: `manual:${id}`, photoId: null, id, alternatives: [] }] },
    id,
    true,
  );
}

/** 반영할 id(화면에 보이는 것 중 선택된 것) */
export function selectedIds(s: ReviewState): string[] {
  return visibleRows(s)
    .map((r) => r.id)
    .filter((id) => s.selected.has(id));
}

/**
 * 반영할 돌파: 그 후보를 찾은 행 중 사진에서 돌파를 읽은 첫 행(사진 순서)의 값, 없으면 null(모름).
 * 대안으로 바꿔도 같은 자리 카드의 돌파이므로 그대로 쓴다.
 */
export function limitBreakOf(s: ReviewState, id: string): 0 | 1 | 2 | 3 | 4 | null {
  const rows = s.rows
    .filter((r) => r.id === id && r.limitBreak != null)
    .sort((a, b) => photoOrder(s, a) - photoOrder(s, b));
  return rows[0]?.limitBreak ?? null;
}
