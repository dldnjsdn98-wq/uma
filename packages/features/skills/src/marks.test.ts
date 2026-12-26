import { describe, expect, it } from 'vitest';
import { effectiveMarks, seedGoal, setBaseRequired, setBookmark } from './marks.ts';
import { prefsStore, type SkillPrefs } from './store.ts';

const prefs = (o: Partial<SkillPrefs> = {}): SkillPrefs => ({
  ...prefsStore.defaults(),
  base: { bookmarks: ['1', '2'], required: ['10', '11'] },
  ...o,
});
const goal = (goalId: string, required: string[] = [], excluded: string[] = []) => ({
  goalId,
  required,
  excluded,
});

describe('북마크·필수(SKL-03)', () => {
  it('목표 없음: base 그대로', () => {
    expect(effectiveMarks(prefs(), null)).toEqual({
      bookmarks: ['1', '2'],
      required: ['10', '11'],
    });
  });

  it('목표 있음: 필수는 목표의 것, 북마크는 아직 안 고쳤으면 base', () => {
    expect(effectiveMarks(prefs(), goal('g', ['99']))).toEqual({
      bookmarks: ['1', '2'],
      required: ['99'],
    });
  });

  it('copy-on-write: 목표에서 처음 고치면 base를 복사해 반영하고 base는 그대로', () => {
    const p = setBookmark(prefs(), 'g', '3', true);
    expect(p.byGoal.g).toEqual({ bookmarks: ['1', '2', '3'] });
    expect(p.base.bookmarks).toEqual(['1', '2']);
    // 고친 뒤에는 base가 바뀌어도 그 목표는 따라가지 않는다
    const p2 = setBookmark(p, null, '4', true);
    expect(effectiveMarks(p2, goal('g')).bookmarks).toEqual(['1', '2', '3']);
    expect(effectiveMarks(p2, goal('h')).bookmarks).toEqual(['1', '2', '4']);
  });

  it('시드 항목(bookmarks null)도 처음 고칠 때 base를 복사한다', () => {
    const p = setBookmark(prefs({ byGoal: { g: { bookmarks: null } } }), 'g', '1', false);
    expect(p.byGoal.g).toEqual({ bookmarks: ['2'] });
  });

  it('목표가 없을 때만 base 필수를 고친다', () => {
    expect(setBaseRequired(prefs(), '12', true).base.required).toEqual(['10', '11', '12']);
    expect(setBaseRequired(prefs(), '10', false).base.required).toEqual(['11']);
  });
});

describe('새 목표의 필수 시작값 = base.required(seedGoal)', () => {
  it('처음 보는 목표: 없는 것만 더하고 항목을 만든다', () => {
    const plan = seedGoal(prefs(), goal('g', ['11', '50']))!;
    expect(plan.addRequired).toEqual(['10']);
    expect(plan.next.byGoal.g).toEqual({ bookmarks: null });
  });

  it('이미 본 목표는 다시 넣지 않는다(사용자가 목표에서 뺀 필수가 되살아나지 않는다)', () => {
    expect(seedGoal(prefs({ byGoal: { g: { bookmarks: ['1'] } } }), goal('g'))).toBeNull();
  });

  it('목표에서 제외한 스킬은 더하지 않는다', () => {
    expect(seedGoal(prefs(), goal('g', [], ['10']))!.addRequired).toEqual(['11']);
  });

  it('없어진 목표의 항목을 정리한다', () => {
    const p = prefs({ byGoal: { old: { bookmarks: ['5'] }, keep: { bookmarks: null } } });
    const plan = seedGoal(p, goal('new'), new Set(['keep', 'new']))!;
    expect(Object.keys(plan.next.byGoal).sort()).toEqual(['keep', 'new']);
  });
});
