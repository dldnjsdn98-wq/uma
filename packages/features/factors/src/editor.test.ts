import { describe, expect, it } from 'vitest';
import { buildFactorCatalog } from '@uma/domain/factors';
import type { FactorEntry } from '@uma/schema/factors';
import { newIndividual } from './actions.ts';
import {
  addBlank,
  addRecognized,
  addText,
  applyRecognized,
  confirmAll,
  joinSameNames,
  normalizeForSave,
  receiptsIndividualName,
  removeEntry,
  splitPhoto,
  updateEntry,
} from './editor.ts';
import { categoryCell, courseCounts, sortScored, scoreAll } from './model.ts';

const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});
const base = (factors: FactorEntry[] = []) =>
  newIndividual({}, { name: 'A', factors, complete: true, images: ['m1', 'm2'] });
const row = (
  name: string,
  stars: 1 | 2 | 3 | null,
  more: Partial<FactorEntry> = {},
): FactorEntry => ({
  id: name,
  name,
  stars,
  reviewed: true,
  sources: ['직접 입력'],
  ...more,
});

describe('편집 규칙', () => {
  it('인식은 이전 인식 행만 바꾸고 직접 넣은 행은 둔다, 완료 해제', () => {
    const ind = base([
      row('스피드', 3),
      row('파워', 1, { origin: 'ocr', sources: ['사진 1 · 1열'], reviewed: false }),
    ]);
    const r = applyRecognized(
      ind,
      [
        { name: '근성', stars: 2, reviewed: false, sources: ['사진 1 · 1열'], origin: 'ocr' },
        { name: '스피드', stars: 3, reviewed: false, sources: ['사진 1 · 2열'], origin: 'ocr' },
      ],
      catalog,
    );
    expect(r.individual.factors.map((f) => f.name)).toEqual(['스피드', '근성']);
    expect(r.duplicates).toBe(1);
    expect(r.individual.complete).toBe(false);
    // 사용자가 확인한 값이라 다시 읽어도 확인이 풀리지 않는다(D271)
    expect(r.individual.factors[0]!.reviewed).toBe(true);
  });
  describe('사용자가 고치거나 확인한 줄은 다시 읽은 값이 덮지 않는다(D271)', () => {
    const ocr = (name: string, stars: 1 | 2 | 3 | null, raw = name) => ({
      name,
      stars,
      reviewed: false,
      sources: ['사진 1 · 1열'],
      origin: 'ocr' as const,
      raw,
    });
    const values = (ind: { factors: readonly FactorEntry[] }) =>
      ind.factors.map((f) => [f.name, f.stars, f.reviewed]);

    it('읽은 줄을 고친 것: 다시 읽어도 남고, 같은 원문이 한 줄 더 생기지 않는다', () => {
      const first = applyRecognized(base(), [ocr('근싱', 1), ocr('지능', 2)], catalog).individual;
      for (const reviewed of [true, false]) {
        const fixed = updateEntry(first, first.factors[0]!.id, {
          name: '근성',
          stars: 3,
          reviewed,
        });
        const again = applyRecognized(fixed, [ocr('근싱', 1), ocr('지능', 3)], catalog);
        // 고치지 않은 줄은 새로 읽은 값으로 바뀐다
        expect(values(again.individual)).toEqual([
          ['근성', 3, reviewed],
          ['지능', 3, false],
        ]);
      }
    });
    it('직접 넣고 확인한 것: 별을 다르게 읽거나 못 읽어도 그대로', () => {
      const ind = base([row('스피드', 3, { origin: 'manual' })]);
      for (const stars of [2, null] as const) {
        expect(values(applyRecognized(ind, [ocr('스피드', stars)], catalog).individual)).toEqual([
          ['스피드', 3, true],
        ]);
        expect(values(addRecognized(ind, [ocr('스피드', stars)], catalog))).toEqual([
          ['스피드', 3, true],
        ]);
      }
    });
  });
  it('이름이 같은 줄이 생기면 한 줄로 합쳐 충돌을 풀 수 있다(D273). 빈 줄은 남긴다', () => {
    const { individual, id } = addBlank(base([row('스피드', 2)]));
    const { individual: two } = addBlank(individual);
    const same = joinSameNames(updateEntry(two, id, { name: '스피드', stars: 3 }), catalog);
    expect(same.factors.map((f) => f.name)).toEqual(['스피드', '']);
    expect(same.factors[0]).toMatchObject({ conflict: true, variants: [2, 3] });
    const solved = joinSameNames(
      updateEntry(same, same.factors[0]!.id, { stars: 3, reviewed: true }),
      catalog,
    );
    expect(solved.factors[0]).toMatchObject({ stars: 3, reviewed: true });
    expect(solved.factors[0]!.conflict).toBeUndefined();
  });
  it('텍스트 추가: 사전 정식명 후보, 확인 전', () => {
    const r = addText(base(), '스피드 3\n잔디 ★★', catalog);
    expect(r.added).toBe(2);
    expect(r.individual.factors.map((f) => [f.name, f.stars, f.reviewed])).toEqual([
      ['스피드', 3, false],
      ['잔디', 2, false],
    ]);
    expect(addText(base(), '\n\n', catalog).added).toBe(0);
  });
  it('칩 수정: 바꾸면 충돌·확인이 풀리고, 확인은 유효할 때만', () => {
    const ind = base([row('스피드', null, { conflict: true, variants: [2, 3], reviewed: false })]);
    const a = updateEntry(ind, '스피드', { stars: 3, reviewed: true });
    expect(a.factors[0]).toMatchObject({ stars: 3, reviewed: true });
    expect(a.factors[0]!.conflict).toBeUndefined();
    expect(a.complete).toBe(false);
    const b = updateEntry(a, '스피드', { name: '파워' });
    expect(b.factors[0]).toMatchObject({ name: '파워', reviewed: false });
    const c = updateEntry(base([row('x', null, { reviewed: false })]), 'x', { reviewed: true });
    expect(c.factors[0]!.reviewed).toBe(false);
    const d = updateEntry(base([row('x', 1, { category: 'other' })]), 'x', { autoCategory: true });
    expect(d.factors[0]!.category).toBeUndefined();
  });
  it('모두 확인: 충돌·별 없음·빈 이름은 건너뛴다', () => {
    const ind = base([
      row('a', 1, { reviewed: false }),
      row('b', null, { reviewed: false }),
      row('c', 2, { reviewed: false, conflict: true }),
      row('', 2, { reviewed: false }),
    ]);
    const r = confirmAll(ind);
    expect(r.count).toBe(1);
    expect(r.individual.factors.map((f) => f.reviewed)).toEqual([true, false, false, false]);
  });
  it('빈 행 추가·삭제, 저장 전 정리', () => {
    const { individual, id } = addBlank(base([row('스피드', 3)]));
    expect(individual.factors).toHaveLength(2);
    expect(normalizeForSave(individual, catalog).factors).toHaveLength(1);
    expect(removeEntry(individual, id).factors).toHaveLength(1);
    expect(normalizeForSave({ ...individual, name: '  ' }, null).name).toBe('새 개체');
  });
  it('사진 분리: 새 개체는 그 사진만, 지금 개체는 다시 확인', () => {
    const ind = base([row('스피드', 3)]);
    const { current, split } = splitPhoto(ind, 'm2', (init) => newIndividual({}, init));
    expect(split).toMatchObject({ images: ['m2'], name: 'A · 분리 2' });
    expect(current).toMatchObject({ images: ['m1'], complete: false });
    expect(current.factors[0]!.reviewed).toBe(false);
  });
});

describe('목록 정렬', () => {
  it('목표 없음: 점수 없이 판정·수정 순', () => {
    const a = { ...base([row('스피드', 3)]), id: 'a', updatedAt: '2026-01-01' };
    const b = { ...base([]), id: 'b', name: '가', updatedAt: '2026-02-01' };
    const list = scoreAll([a, b], catalog, null, { minSkills: 0, minHidden: 0, required: [] });
    expect(list.every((s) => s.score === null)).toBe(true);
    expect(sortScored(list, 'score').map((s) => s.individual.id)).toEqual(['b', 'a']);
    expect(sortScored(list, 'name').map((s) => s.individual.id)).toEqual(['b', 'a']);
  });
});

describe('목록 집계(FAC-09)', () => {
  it('분류 칸: N종 S★, 별 미확인 수, 없으면 null', () => {
    expect(categoryCell({ types: 0, stars: 0, unknownStars: 0 })).toBeNull();
    expect(categoryCell({ types: 3, stars: 7, unknownStars: 1 })).toEqual({
      text: '3종 7★',
      unknown: 1,
    });
  });
  it('마장 판정: 유효·제외(불일치)·확인 필요', () => {
    expect(courseCounts({ counts: { valid: 4, mismatch: 2, pending: 1 } })).toEqual({
      valid: 4,
      excluded: 2,
      check: 1,
    });
  });
});

describe('분류 근거 문장', async () => {
  const { evidenceText } = await import('./ChipEditDialog.tsx');
  it('주소는 빼고 설명만', () => {
    expect(
      evidenceText(
        'https://uma.inven.co.kr/x?vtype=pc · 한국어명/ID 대조 + https://wikiwiki.jp/y · 분류/효과 대조',
      ),
    ).toBe('한국어명/ID 대조 · 분류/효과 대조');
    expect(evidenceText('https://a.b/c')).toBe('');
    expect(evidenceText('기초 능력치 인자')).toBe('기초 능력치 인자');
  });
});

describe('영수증으로 보낼 때 개체 이름(RCP-01)', () => {
  it('이름을 다듬어 넘기고, 비어 있으면 넘기지 않는다', () => {
    expect(receiptsIndividualName({ name: ' 키타산 블랙 3번 ' })).toBe('키타산 블랙 3번');
    expect(receiptsIndividualName({ name: '   ' })).toBeUndefined();
    expect(receiptsIndividualName({ name: '' })).toBeUndefined();
  });
});
