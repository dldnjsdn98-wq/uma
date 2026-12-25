/**
 * 인자 이름 맞추기를 실제 사전 전체로 확인(D179). ML Kit이 낸 세 가지 잘못을 모든 이름에 넣어, 맞는 이름이 되거나
 * 못 맞출 뿐 다른 이름으로 바뀌지 않는지 본다.
 */
import { describe, expect, it } from 'vitest';
import { buildFactorCatalog, suggestFactorName } from '@uma/domain/factors';
import type { FactorCatalogFile, FactorDetailsFile } from '@uma/schema/data';
import { readJson, skillIndexFile } from './load.ts';

const skills = skillIndexFile().items;
const catalog = buildFactorCatalog({
  skills,
  details: readJson<FactorDetailsFile>('packages/data/generated/factor-details.json').items,
  catalog: readJson<FactorCatalogFile>('packages/data/generated/factor-catalog.json'),
});
const names = catalog.names();
/** 맞춘 이름. 못 맞췄으면 null */
const read = (name: string) => {
  const r = suggestFactorName({ name, reviewed: true }, catalog);
  expect(r.reviewed && r.nameMethod !== undefined, name).toBe(false);
  return r.nameMethod ? r.name : null;
};
/** 처음·가운데·끝 글자를 하나씩 다른 글자로 바꾼 모양 */
const garble = (s: string) => {
  const chars = [...s];
  return [0, chars.length >> 1, chars.length - 1]
    .filter((i) => /[^\s・·-]/.test(chars[i]!))
    .map((i) => chars.map((c, k) => (k === i ? '뷁' : c)).join(''));
};
/** [읽은 이름, 진짜 이름] 가운데 다른 이름이 된 것과 맞춘 수 */
const check = (cases: readonly (readonly [string, string])[]) => {
  const got = cases.map(([from, want]) => ({ from, want, name: read(from) }));
  return {
    wrong: got.filter((g) => g.name !== null && g.name !== g.want),
    ok: got.filter((g) => g.name === g.want).length / got.length,
  };
};
const circles = names.filter((n) => n.endsWith('○')).map((n) => [n, n.slice(0, -1)] as const);

describe('실제 사전 전체의 이름 맞추기(D179)', () => {
  it('실기기에서 못 고친 세 줄을 맞춘다', () => {
    expect(['코녀 달인0', '마일 직선이', '풍식제 시나리오- 마'].map(read)).toEqual([
      '코너 달인○',
      '마일 직선○',
      '풍식제 시나리오・마늘',
    ]);
  });
  it('글자 하나와 ○를 함께 잘못 읽음', () => {
    const r = check(
      circles.flatMap(([n, base]) =>
        garble(base).flatMap((g) => ['0', 'O', '()'].map((z) => [g + z, n] as const)),
      ),
    );
    expect(r.wrong).toEqual([]);
    expect(r.ok).toBeGreaterThan(0.85);
  }, 60_000);
  it('○를 다른 글자로 읽음', () => {
    const r = check(
      circles.flatMap(([n, base]) => ['이', '으'].map((z) => [base + z, n] as const)),
    );
    expect(r.wrong).toEqual([]);
    expect(r.ok).toBe(1);
  }, 60_000);
  it('가운뎃점을 -로 읽음(글자 하나를 함께 틀려도)', () => {
    const dashed = names
      .filter((n) => /[・·]/.test(n))
      .map((n) => [n.replace(/\s*[・·]\s*/g, '- '), n] as const);
    const r = check(dashed.flatMap(([d, n]) => [d, ...garble(d)].map((x) => [x, n] as const)));
    expect(r.wrong).toEqual([]);
    expect(r.ok).toBeGreaterThan(0.85);
  }, 60_000);
  it('진짜 -가 든 이름은 그대로다', () => {
    const real = names.filter((n) => n.includes('-'));
    expect(real.length).toBeGreaterThan(0);
    expect(check(real.flatMap((n) => [n, ...garble(n)].map((x) => [x, n] as const)))).toEqual({
      wrong: [],
      ok: 1,
    });
  }, 60_000);
  it('사전에 없는 스킬은 새로 맞추지 않는다(인자가 아닌 ×는 뺀다)', () => {
    const outside = skills.filter((s) => !catalog.get(s.name) && !s.name.endsWith('×'));
    const cases = outside.flatMap((s) => {
      const base = s.name.replace(/[○◎]$/, '');
      return [`${base}0`, `${base}이`].map((x) => ({ x, got: read(x) }));
    });
    expect(cases.length).toBeGreaterThan(1000);
    // 가까운 이름을 그대로 찾는 예전 규칙에 걸리는 것은 있어도, 잘못 읽은 모양을 고쳐서 생기는 것은 없다
    expect(cases.filter((c) => c.got?.endsWith('○'))).toEqual([]);
  }, 60_000);
});
