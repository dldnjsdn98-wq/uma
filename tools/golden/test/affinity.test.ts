/** 상성 골든 대조(T09): legacy makeAffinity/affinityBreakdown과 같은 값 */
import { describe, expect, it } from 'vitest';
import { baseAffinity, buildAffinityIndex } from '@uma/domain/affinity';
import type { AffinityFile } from '@uma/schema/data';
import { readJson } from './load.ts';

interface Golden {
  cases: {
    pairs: { ids: string[]; value: number | null }[];
    triples: { ids: string[]; value: number | null }[];
    trees: { characterIds: string[]; base: number }[];
  };
}
const golden = readJson<Golden>('fixtures/golden/affinity.json');
const index = buildAffinityIndex(readJson<AffinityFile>('packages/data/generated/affinity.json'));

describe('상성 골든', () => {
  it('2인·3인', () => {
    for (const c of [...golden.cases.pairs, ...golden.cases.triples])
      expect(index.score(c.ids), c.ids.join()).toBe(c.value);
  });
  it('7항 기본 상성', () => {
    for (const t of golden.cases.trees) {
      const b = baseAffinity(t.characterIds, index);
      expect(b.complete).toBe(true);
      expect(b.base, t.characterIds.join()).toBe(t.base);
    }
  });
});
