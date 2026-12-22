import { describe, expect, it } from 'vitest';
import {
  addManual,
  limitBreakOf,
  chooseAlternative,
  emptyReview,
  photosOf,
  removePhoto,
  selectAll,
  selectedIds,
  setPhotoResult,
  toggle,
  visibleRows,
} from './review.ts';

const g = (x: number, ...hits: [string, number][]) => ({
  x,
  y: 0,
  hits: hits.map(([id, count]) => ({ id, count })),
});

describe('결과 검토 상태', () => {
  const s0 = setPhotoResult(
    setPhotoResult(emptyReview(), 'p1', [g(0, ['a', 30], ['a2', 12]), g(100, ['b', 20])]),
    'p2',
    [g(0, ['b', 25]), g(100, ['c', 15])],
  );

  it('기본은 선택 안 됨, 후보 id로 중복을 뺀다', () => {
    expect(visibleRows(s0).map((r) => [r.photoId, r.id])).toEqual([
      ['p1', 'a'],
      ['p1', 'b'],
      ['p2', 'c'],
    ]);
    expect(selectedIds(s0)).toEqual([]);
    expect(photosOf(s0, 'b')).toEqual(['p1', 'p2']);
  });

  it('사진 하나를 지우면 그 사진 결과만 지워진다', () => {
    const sel = selectAll(s0, true);
    const r = removePhoto(sel, 'p1');
    // a는 p1에만 있었으므로 사라지고, b는 p2의 행이 대신 보인다
    expect(visibleRows(r).map((x) => [x.photoId, x.id])).toEqual([
      ['p2', 'b'],
      ['p2', 'c'],
    ]);
    expect(selectedIds(r)).toEqual(['b', 'c']);
    expect(r.photos).toEqual(['p2']);
    // p2 결과는 그대로
    expect(r.rows.filter((x) => x.photoId === 'p2')).toEqual(
      s0.rows.filter((x) => x.photoId === 'p2'),
    );
  });

  it('같은 사진을 다시 대조하면 그 사진 결과만 바뀐다', () => {
    const r = setPhotoResult(s0, 'p1', [g(0, ['d', 9])]);
    expect(visibleRows(r).map((x) => x.id)).toEqual(['d', 'b', 'c']);
  });

  it('대안으로 바꾸면 선택도 따라간다', () => {
    const key = visibleRows(s0)[0]!.key;
    const r = chooseAlternative(toggle(s0, 'a'), key, 'a2');
    expect(visibleRows(r)[0]!.id).toBe('a2');
    expect(selectedIds(r)).toEqual(['a2']);
    expect(chooseAlternative(r, key, 'zzz')).toBe(r);
  });

  it('직접 추가는 선택된 상태로 맨 뒤에, 이미 있으면 선택만', () => {
    let r = addManual(s0, 'z');
    expect(visibleRows(r).at(-1)).toMatchObject({ id: 'z', photoId: null });
    expect(selectedIds(r)).toEqual(['z']);
    r = addManual(r, 'b');
    expect(visibleRows(r)).toHaveLength(4);
    expect(selectedIds(r)).toEqual(['b', 'z']);
    // 사진을 지워도 직접 추가는 남는다
    expect(selectedIds(removePhoto(r, 'p1'))).toEqual(['b', 'z']);
  });

  it('전체 선택·해제', () => {
    expect(selectedIds(selectAll(s0, true))).toEqual(['a', 'b', 'c']);
    expect(selectedIds(selectAll(selectAll(s0, true), false))).toEqual([]);
  });

  it('사진에서 읽은 돌파를 행에 두고, 반영 값은 사진 순서로 처음 읽은 값', () => {
    let r = setPhotoResult(emptyReview(), 'p1', [{ ...g(0, ['s1', 20]), limitBreak: null }]);
    r = setPhotoResult(r, 'p2', [
      { ...g(0, ['s1', 20]), limitBreak: 3 },
      { ...g(100, ['s2', 9]), limitBreak: 4 },
    ]);
    expect(limitBreakOf(r, 's1')).toBe(3);
    expect(limitBreakOf(r, 's2')).toBe(4);
    expect(limitBreakOf(addManual(r, 's3'), 's3')).toBeNull();
    // 대안으로 바꿔도 같은 자리 카드의 돌파
    r = setPhotoResult(emptyReview(), 'p1', [{ ...g(0, ['a', 20], ['b', 10]), limitBreak: 2 }]);
    r = chooseAlternative(r, visibleRows(r)[0]!.key, 'b');
    expect(limitBreakOf(r, 'b')).toBe(2);
  });
});
