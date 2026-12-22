import { pick, rng } from '../../../../fixtures/shared/random.mjs';
import { data, legacy } from '../lib/legacy.mjs';
import { meta } from './common.mjs';

/** 인자 평가 */
export async function factorCases() {
  const skillsDb = data('skills.json');
  const { events } = data('events.json');
  const factorCatalog = data('factor-catalog.json');
  const factorDetails = data('factor-details.json');
  const { makeCatalog, evaluateIndividual, classifyFactor } = await legacy('factor-engine.js');
  const fcat = makeCatalog(skillsDb.skills, [
    ...factorDetails.entries.filter((f) => f.localized !== false),
    ...factorCatalog.entries,
    ...factorCatalog.raceNames.map((name) => ({
      name,
      category: '경기장',
      evidence: factorCatalog.raceEvidence,
      verified: false,
    })),
  ]);
  const names = [...new Set([...fcat.values()].map((e) => e.name))].sort();
  const r = rng(5);
  const cases = [];
  const run = (i, ev, style, factors, criteria) => {
    const res = evaluateIndividual(
      { id: `g${i}`, name: `G${i}`, complete: true, factors },
      { catalog: fcat, event: ev, style, criteria },
    );
    cases.push({
      eventId: ev.id,
      style,
      criteria,
      factors: factors.map(({ name, stars }) => ({ name, stars })),
      expected: {
        status: res.status,
        skills: res.skills,
        hidden: res.hidden,
        counts: res.counts,
        summary: res.summary,
        reasons: res.reasons,
        rows: res.rows.map((row) => ({
          name: row.name,
          category: row.category,
          status: row.status,
        })),
      },
    });
  };
  // 무작위 인자 조합
  for (let i = 0; i < 50; i++) {
    const ev = events[i % events.length];
    const style = String(1 + (i % 4));
    const factors = pick(r, names, 3 + Math.floor(r() * 25)).map((name) => ({
      name,
      stars: 1 + Math.floor(r() * 3),
      reviewed: true,
      sources: ['golden'],
    }));
    const criteria = {
      minSkills: Math.floor(r() * 8),
      minHidden: Math.floor(r() * 2),
      required: [],
    };
    if (i % 5 === 0 && factors.length)
      criteria.required.push({ name: factors[0].name, stars: 1 + Math.floor(r() * 3) });
    run(i, ev, style, factors, criteria);
  }
  // 확정 대회에서 유효한 인자만 골라 '통과'·'미달' 경계를 고정
  const confirmed = events.find((e) => e.status === 'confirmed');
  for (let i = 0; i < 20; i++) {
    const style = String(1 + (i % 4));
    const valid = names.filter(
      (name) =>
        classifyFactor({ name, stars: 3, reviewed: true }, fcat, confirmed, style).status ===
        '유효',
    );
    const factors = pick(r, valid, 2 + Math.floor(r() * 12)).map((name) => ({
      name,
      stars: 1 + Math.floor(r() * 3),
      reviewed: true,
      sources: ['golden'],
    }));
    const criteria = { minSkills: Math.floor(r() * 6), minHidden: 0, required: [] };
    run(50 + i, confirmed, style, factors, criteria);
  }
  return {
    meta: meta('인자 평가', 'factor-engine.js makeCatalog + evaluateIndividual'),
    notes: [
      '인자 사전은 현행 앱과 같이 skills + factor-details(localized) + factor-catalog + 레이스명으로 구성',
      '개체는 complete=true, 모든 인자 reviewed=true',
    ],
    cases,
  };
}
