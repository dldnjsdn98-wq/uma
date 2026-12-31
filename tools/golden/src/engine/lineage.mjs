import { pick, rng } from '../../../../fixtures/shared/random.mjs';
import { data, legacy } from '../lib/legacy.mjs';
import { meta } from './common.mjs';

/** 가계도 빠른 탐색(T09) */
export async function lineageCases() {
  const catalog = data('catalog.json');
  const affinityData = data('affinity.json');
  const { searchPlans } = await legacy('campaign-engine.js');
  const { allocateFactors, starsNeeded, trainingTargets, raceTypes } = await legacy('lineage.js');
  const skillCatalog = data('inherited-skills.json').skills;
  const cards = catalog.cards;
  const known = new Set(affinityData.groups.flatMap((g) => g.members));
  const apt = (c, t) => c['aptitude' + t[0].toUpperCase() + t.slice(1)];
  const PACE_KEY = { escape: 'runner', 1: 'runner', 2: 'leader', 3: 'betweener', 4: 'chaser' };
  const DIST = {
    short: [1200, 1400],
    mile: [1600, 1800],
    middle: [2000, 2200, 2400],
    long: [2500, 3000, 3200],
  };
  const r = rng(9);
  const cases = [];
  // 주자 적성에 맞는 대회(마장·각질 A, 거리는 B 이상)를 고르고, 남길 적인자는 A가 아닌 대회 종류(없으면 거리)
  const runners = cards.filter((c) => known.has(c.characterId));
  while (cases.length < 24) {
    const i = cases.length;
    const runner = pick(r, runners, 1)[0];
    const paces = ['escape', '1', '2', '3', '4'].filter((p) => apt(runner, PACE_KEY[p]) >= 7);
    const surfaces = ['turf', 'dirt'].filter((t) => apt(runner, t) >= 7);
    const dists = Object.keys(DIST).filter((d) => apt(runner, d) >= 5);
    if (!paces.length || !surfaces.length || !dists.length) continue;
    const pace = paces[Math.floor(r() * paces.length)];
    const surface = surfaces[Math.floor(r() * surfaces.length)];
    const dtype = dists[Math.floor(r() * dists.length)];
    const distance = DIST[dtype][Math.floor(r() * DIST[dtype].length)];
    const race = { surface, distance, style: pace };
    const output = raceTypes(race).find((t) => apt(runner, t) < 7) ?? raceTypes(race)[1];
    const missing = pick(r, cards, Math.floor(cards.length * (0.2 + r() * 0.3))).map((c) =>
      String(c.id),
    );
    const owned = cards.map((c) => String(c.id)).filter((id) => !missing.includes(id));
    const eligible = (id) => {
      const c = cards.find((x) => String(x.id) === id);
      return (
        c &&
        c.characterId !== runner.characterId &&
        known.has(c.characterId) &&
        allocateFactors(starsNeeded(c, { ...trainingTargets(c), [output]: 7 }), 6, [], output)
      );
    };
    // 앞 12건은 계승기 없음, 뒤는 보유·자격 있는 의상의 계승기 1~2개(18건부터 하나는 부모 고정)
    const requiredSkills =
      i < 12
        ? []
        : pick(
            r,
            skillCatalog.filter((s) => owned.includes(s.cards[0]) && eligible(s.cards[0])),
            1 + (i % 2),
          ).map((s) => s.id);
    const parentRequiredSkills = i >= 18 ? requiredSkills.slice(0, 1) : [];
    const out = searchPlans(
      { id: String(runner.id), style: pace },
      null,
      cards,
      owned,
      affinityData,
      {
        race,
        output,
        requiredSkills,
        parentRequiredSkills,
        skillCatalog,
      },
    );
    cases.push({
      runner: String(runner.id),
      pace,
      surface,
      distance,
      output,
      missing: missing.sort(),
      requiredSkills,
      parentRequiredSkills,
      score: out.alternatives[0]?.score.base ?? null,
      scores: out.alternatives.map((a) => a.score.base),
      slots: out.alternatives[0]?.slots ?? null,
      error: out.alternatives.length ? null : out.error,
    });
  }
  return {
    meta: meta(
      '가계도 빠른 탐색',
      'campaign-engine.js searchPlans(빔 40 · 윗세대 검증 300 · 대안 3)',
    ),
    notes: [
      'cards = catalog 전체(271), owned = 전체 - missing',
      '대회는 주자 적성에 맞춰 고르고(마장·각질 A, 거리 B 이상), output = A가 아닌 대회 종류(없으면 거리)',
      'score = 1순위 대안의 7항 기본 상성(GⅠ 보정 제외), 실패면 null과 error',
    ],
    cases,
  };
}
