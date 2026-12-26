/**
 * 생성 데이터에 있는 조건 키는 모두 한국어 이름이 있거나, 뜻을 확인하지 못했다고 적어 둔 키다.
 * 실패하면 새 키가 들어온 것이다: 뜻을 확인해 `KEY_LABELS`에 이름을 넣고, 확인할 수 없으면
 * `UNCONFIRMED_KEYS`에 넣는다(둘 다 packages/domain/src/skills/describe.ts).
 */
import { expect, it } from 'vitest';
import { parseCondition } from '@uma/domain/conditions';
import { hasConditionLabel, UNCONFIRMED_KEYS } from '@uma/domain/skills';
import { skillDetailsFile, skillIndexFile } from './load.ts';

const keysOf = (groups: readonly { precondition: string; condition: string }[]) =>
  groups
    .flatMap((g) => [g.precondition, g.condition])
    .flatMap((expr) => parseCondition(expr).branches.flat())
    .flatMap((term) => (term.kind === 'compare' ? [term.key] : []));

it('이름 없는 조건 키가 없다', () => {
  const keys = new Set([
    ...skillIndexFile().items.flatMap((s) => keysOf(s.conditionGroups)),
    ...skillDetailsFile().items.flatMap((s) => keysOf(s.groups)),
  ]);
  expect(keys.size).toBeGreaterThan(100);
  const unnamed = [...keys].filter((k) => !hasConditionLabel(k)).sort();
  expect(unnamed).toEqual([...UNCONFIRMED_KEYS].sort());
});
