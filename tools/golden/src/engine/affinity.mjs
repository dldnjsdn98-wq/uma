import { pick, rng } from '../../../../fixtures/shared/random.mjs';
import { data, legacy } from '../lib/legacy.mjs';
import { meta } from './common.mjs';

/** 상성 점수: 쌍·3인·7칸 가계도 */
export async function affinityCases() {
  const catalog = data('catalog.json');
  const affinityData = data('affinity.json');
  const { makeAffinity, affinityBreakdown } = await legacy('campaign-engine.js');
  const aff = makeAffinity(affinityData);
  const chars = [...new Set(catalog.cards.map((c) => c.characterId))].sort((a, b) => a - b);
  const known = new Set(affinityData.groups.flatMap((g) => g.members));
  const withData = chars.filter((c) => known.has(c));
  const r = rng(1);
  // 10건 중 1건은 상성 데이터가 없는 캐릭터를 섞어 null 처리도 고정한다
  const pool = (i) => (i % 10 === 9 ? chars : withData);
  const pairs = [];
  for (let i = 0; i < 300; i++) {
    const ids = pick(r, pool(i), 2);
    pairs.push({ ids: ids.map(String), value: aff(ids) });
  }
  const triples = [];
  for (let i = 0; i < 300; i++) {
    const ids = pick(r, pool(i), 3);
    triples.push({ ids: ids.map(String), value: aff(ids) });
  }
  // 7칸 가계도(0=본인, 1·2=부모, 3~6=조부모) 상성 합계
  const trees = [];
  for (let i = 0; i < 60; i++) {
    const ids = pick(r, withData, 7);
    const nodes = ids.map((characterId) => ({ characterId }));
    const s = affinityBreakdown(nodes, aff, {}, {});
    trees.push({ characterIds: ids.map(String), base: s.base ?? null, total: s.total ?? null });
  }
  return {
    meta: meta('상성 점수', 'campaign-engine.js makeAffinity / affinityBreakdown(G1 보너스 없음)'),
    notes: [
      'value: 캐릭터 2명·3명이 함께 속한 상성 그룹 point 합. 같은 캐릭터 중복 0, 데이터 없는 캐릭터 null',
    ],
    cases: { pairs, triples, trees },
  };
}
