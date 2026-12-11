import { describe, expect, it } from 'vitest';
import { parseEffectsPage } from '../src/collect/utools-parse';
import { courseMismatch } from '../src/collect/utools-margins';

/** RSC 페이로드 조각을 흉내 낸 작은 페이지(실제 구조: self.__next_f.push([1, "id:JSON\n…"])) */
function page(records: unknown[], split = 2): string {
  const payload = records.map((r, i) => `${i + 1}:${JSON.stringify(r)}`).join('\n') + '\n';
  const cut = Math.floor(payload.length / split);
  const parts = [payload.slice(0, cut), payload.slice(cut)];
  return (
    '<html><body>' +
    '<script>self.__next_f.push([0])</script>' +
    parts.map((p) => `<script>self.__next_f.push(${JSON.stringify([1, p])})</script>`).join('') +
    '</body></html>'
  );
}

const course = { id: 10906, distance: 2200, ground: 1, turn: 1, raceTrackId: 10009, inout: 2 };
const root = {
  typeId: 'runner',
  defaultVt: [
    [0, 3, 0],
    [106.7, 24.78, 2200],
  ],
  effectData: { '200011': [] },
  course,
  skills: [
    {
      id: 200014,
      expectedEffect: 0.888578,
      needSkillPoint: 130,
      lowerSkillIPtMap: { 2: { id: 200012, pt: 90 }, 1: { id: 200011, pt: 110 } },
    },
    { id: 200011, expectedEffect: 0.51348, needSkillPoint: 110, lowerSkillIPtMap: {} },
    { id: 200011, expectedEffect: 9, needSkillPoint: 1 },
    { id: 900201, expectedEffect: 'x' },
  ],
};

describe('u-tools 효과 페이지 파서', () => {
  it('루트·스킬 행을 뽑고 id 순으로 정렬, 중복은 처음 것', () => {
    const p = parseEffectsPage(page([['$', 'div', null, {}], root]), 'runner')!;
    expect(p.course).toEqual({ id: 10906, distance: 2200, raceTrackId: 10009, ground: 1 });
    expect(p.baseline).toEqual(root.defaultVt);
    expect(p.rows).toEqual([
      ['200011', 0.51348, 110, []],
      [
        '200014',
        0.888578,
        130,
        [
          [1, '200011', 110],
          [2, '200012', 90],
        ],
      ],
    ]);
  });

  it('각질이 다르거나 루트가 없으면 null', () => {
    expect(parseEffectsPage(page([root]), 'leader')).toBeNull();
    expect(parseEffectsPage('<html></html>', 'runner')).toBeNull();
  });

  it('코스 검증: id·거리·경기장·마장', () => {
    const ours = { courseKey: '10906', trackId: '10009', length: 2200, terrain: 1 };
    expect(courseMismatch(ours, { ...course })).toBeNull();
    expect(courseMismatch(ours, { ...course, distance: 2000 })).toBe('거리 2000≠2200');
    expect(courseMismatch({ ...ours, terrain: 2 }, course)).toBe('마장 1≠2');
  });
});
