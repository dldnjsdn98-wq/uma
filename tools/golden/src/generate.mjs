/**
 * legacy 엔진으로 회귀 기준값(골든 파일)을 만든다.
 *
 *   node tools/golden/src/generate.mjs           # fixtures/golden/*.json 생성
 *   node tools/golden/src/generate.mjs --check   # 다시 계산해 커밋된 파일과 비교
 *
 * - 저장소에서 legacy/를 실행하는 곳은 이 도구뿐이다(새 코드에서 import 금지 규칙의 예외: 기준값 생성 전용).
 * - 입력은 legacy/dist/data(현행 데이터)와 고정 시드 난수로 만든 시나리오다. 시각·환경에 의존하지 않는다.
 * - 각 파일은 { meta, cases } 형태이고, case에는 새 구현이 같은 입력을 재구성할 수 있도록 입력(id 등)을 함께 담는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '../../..');
const LEGACY = path.join(REPO, 'legacy/dist');
const OUT = path.join(REPO, 'fixtures/golden');
const check = process.argv.includes('--check');

const legacy = (m) => import(pathToFileURL(path.join(LEGACY, m)).href);
const data = (f) => JSON.parse(fs.readFileSync(path.join(LEGACY, 'data', f), 'utf8'));

/** mulberry32: 고정 시드 난수 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list, n) => {
  const copy = [...list];
  const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
  return out;
};
const round = (v, d = 6) => (typeof v === 'number' ? Math.round(v * 10 ** d) / 10 ** d : v);

const meta = (name, how) => ({
  name,
  generatedBy: 'tools/golden/src/generate.mjs',
  engine: how,
  inputs: 'legacy/dist/data (현행 데이터) + 고정 시드 시나리오',
});

// ── 원본 데이터 ─────────────────────────────────────────
const catalog = data('catalog.json');
const skillsDb = data('skills.json');
const events = data('events.json').events;
const affinityData = data('affinity.json');
const performanceDb = data('support-performance.json');
const factorCatalog = data('factor-catalog.json');
const factorDetails = data('factor-details.json');

const outputs = {};

// ── 1) 상성 점수 ────────────────────────────────────────
{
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
  outputs['affinity.json'] = {
    meta: meta('상성 점수', 'campaign-engine.js makeAffinity / affinityBreakdown(G1 보너스 없음)'),
    notes: [
      'value: 캐릭터 2명·3명이 함께 속한 상성 그룹 point 합. 같은 캐릭터 중복 0, 데이터 없는 캐릭터 null',
    ],
    cases: { pairs, triples, trees },
  };
}

// ── 2) 조건 판정(대회·각질 정적 판정) ──────────────────
{
  const { compatibility } = await legacy('recommendation-engine.js');
  const code = (res) =>
    res.banned ? 'B' : res.unknown && res.valid ? 'U' : res.valid ? 'V' : res.unknown ? 'u' : 'X';
  const cases = [];
  const ids = skillsDb.skills.map((s) => s.id);
  for (const ev of events) {
    for (const style of ['1', '2', '3', '4']) {
      cases.push({
        eventId: ev.id,
        style,
        results: skillsDb.skills.map((s) => code(compatibility(s, ev, style))).join(''),
      });
    }
  }
  outputs['conditions.json'] = {
    meta: meta('스킬 조건 판정', 'recommendation-engine.js compatibility(skill, event, style)'),
    notes: [
      'results[i]는 skillIds[i]의 판정: V=적합, X=부적합, B=대회 금지, U=조건 데이터 없음(적합 처리), u=모르는 조건 키 포함(부적합)',
      '입력 스킬 조건은 legacy/dist/data/skills.json의 conditions, 대회는 events.json',
    ],
    skillIds: ids,
    cases,
  };
}

// ── 3) MCKP(스킬 포인트 구입 최적화) ───────────────────
{
  const { optimizePurchases } = await legacy('skill-budget-engine.js');
  const r = rng(3);
  const cases = [];
  for (let i = 0; i < 80; i++) {
    const n = 6 + Math.floor(r() * 14);
    const groups = Math.max(2, Math.floor(n * 0.6));
    const rows = Array.from({ length: n }, (_, k) => {
      const required = r() < 0.12;
      return {
        id: `s${k}`,
        name: `s${k}`,
        group: `g${Math.floor(r() * groups)}`,
        cost: [0, 60, 90, 102, 110, 119, 136, 153, 170, 180, 200, 240][Math.floor(r() * 12)],
        value: r() < 0.08 ? null : Math.round(r() * 1000) / 100,
        reason: r() < 0.05 ? '각질 불일치' : '',
        required,
        unvaluedRequired: required && r() < 0.3,
      };
    });
    const budget = 200 + Math.floor(r() * 1200);
    let expected;
    try {
      const res = optimizePurchases(
        rows.map((x) => ({ ...x })),
        budget,
      );
      expected = {
        ok: true,
        ids: res.items.map((x) => x.id).sort(),
        cost: res.cost,
        value: round(res.value),
        remaining: res.remaining,
      };
    } catch (e) {
      expected = { ok: false, error: String(e.message) };
    }
    cases.push({ budget, rows, expected });
  }
  outputs['mckp.json'] = {
    meta: meta('스킬 구입 최적화(MCKP)', 'skill-budget-engine.js optimizePurchases(rows, budget)'),
    notes: [
      '같은 group은 하나만 구입(계열 배타), required는 반드시 포함, value=null은 가치 미상, reason이 있으면 제외 대상',
    ],
    cases,
  };
}

// ── 3b) 구입장 전 과정(한신 2200, 실제 스킬·마신차) — T13 ──
{
  const { preparePurchases, optimizePurchases } = await legacy('skill-budget-engine.js');
  const marginData = data('skill-margins.json');
  const ev = events.find((e) => e.id === 'cm39');
  const byId = new Map(skillsDb.skills.map((s) => [String(s.id), s]));
  const r = rng(13);
  const cases = [];
  for (const style of ['1', '2', '3', '4']) {
    const measured = [
      ...new Set(marginData.rows.filter((m) => m.style === style).map((m) => m.skillId)),
    ].filter((id) => byId.has(id));
    const others = skillsDb.skills.map((s) => String(s.id));
    for (let i = 0; i < 8; i++) {
      // 수집값 있는 스킬 위주 + 아무 스킬 몇 개(조건 불일치·값 없음 포함)
      const ids = [...pick(r, measured, 14 + Math.floor(r() * 12)), ...pick(r, others, 3)];
      const rows = ids.map((id) => ({
        id,
        name: byId.get(id).name,
        cost: [60, 90, 102, 110, 119, 136, 153, 170, 180, 200, 240, 300][Math.floor(r() * 12)],
        hintLevel: null,
        reviewed: true,
        owned: r() < 0.08,
        required: r() < 0.06,
      }));
      const budget = 300 + Math.floor(r() * 2200);
      const prepared = preparePurchases(
        rows.map((x) => ({ ...x })),
        skillsDb.skills,
        marginData,
        ev,
        style,
      );
      let expected;
      try {
        const res = optimizePurchases(prepared, budget);
        expected = {
          ok: true,
          ids: res.items.map((x) => x.id).sort(),
          cost: res.cost,
          value: round(res.value),
          remaining: res.remaining,
        };
      } catch (e) {
        expected = { ok: false, error: String(e.message) };
      }
      cases.push({
        eventId: ev.id,
        style,
        budget,
        rows,
        prepared: prepared.map((p) => ({ id: p.id, value: round(p.value), reason: p.reason })),
        expected,
      });
    }
  }
  outputs['mckp-hanshin.json'] = {
    meta: meta(
      '스킬 구입장 전 과정(한신 2200)',
      'skill-budget-engine.js preparePurchases(rows, skills, skill-margins, cm39, style) + optimizePurchases',
    ),
    notes: [
      '대회 cm39(한신 잔디 2200m 우) × 각질 1~4 × 8케이스. 행은 모두 확인(reviewed)된 상태, 비용은 직접 입력값',
      'prepared: 행별 증분 가치(습득 같은 계열 차감)와 제외 사유(현행 문구)',
    ],
    cases,
  };
}

// ── 4) 균형 덱 ──────────────────────────────────────────
{
  const { balancedDeck, BALANCED_WEIGHTS } = await legacy('balanced-deck.js');
  const { rankSkills, families, recommendationPool } = await legacy('recommendation-engine.js');
  const familyMap = families(skillsDb.skills);
  const allSupports = catalog.supports.map((s) => ({ ...s, id: String(s.id) }));
  const ssr = allSupports.filter((s) => s.rarity === 3).map((s) => s.id);
  const chars = [...new Set(catalog.cards.map((c) => c.characterId))].sort((a, b) => a - b);
  const r = rng(4);
  const cases = [];
  for (const ev of events) {
    for (const style of ['1', '2', '3', '4']) {
      for (const includeLower of [false, true]) {
        const ownedSsr = pick(r, ssr, 40 + Math.floor(r() * 60)).sort();
        const runnerCharacterId = chars[Math.floor(r() * chars.length)];
        const ranked = rankSkills(skillsDb.skills, {
          event: ev,
          style,
          bookmarks: [],
          required: [],
          mainSkills: new Set(),
          familyMap,
        });
        const trainable = ranked.filter(
          (s) => s.localized && s.factorEligible && (s.hint.length || s.event.length),
        );
        const own = allSupports.filter((c) => c.rarity < 3 || ownedSsr.includes(c.id));
        const allowed = recommendationPool(allSupports, includeLower);
        const report = balancedDeck({
          owned: recommendationPool(own, includeLower),
          all: allowed,
          supports: skillsDb.supports,
          ranked: trainable,
          performance: performanceDb.cards.filter((c) => allowed.some((x) => x.id === c.id)),
          runnerCharacterId,
          bodySkills: [],
          level: 50,
          weights: BALANCED_WEIGHTS,
        });
        cases.push({
          eventId: ev.id,
          style,
          includeLowerRarity: includeLower,
          runnerCharacterId: String(runnerCharacterId),
          ownedSsr,
          expected: { deck: report.deck, missingRequired: report.missingRequired ?? [] },
        });
      }
    }
  }
  outputs['balanced-deck.json'] = {
    meta: meta(
      '균형 덱',
      'balanced-deck.js balancedDeck (rankSkills → 육성 가능 스킬, level 50, 기본 가중치)',
    ),
    notes: [
      'owned = R·SR 전부 + ownedSsr, includeLowerRarity=false면 SSR만 후보',
      `기본 가중치: ${JSON.stringify(BALANCED_WEIGHTS)}`,
    ],
    cases,
  };
}

// ── 5) 인자 평가 ────────────────────────────────────────
{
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
  outputs['factor-evaluation.json'] = {
    meta: meta('인자 평가', 'factor-engine.js makeCatalog + evaluateIndividual'),
    notes: [
      '인자 사전은 현행 앱과 같이 skills + factor-details(localized) + factor-catalog + 레이스명으로 구성',
      '개체는 complete=true, 모든 인자 reviewed=true',
    ],
    cases,
  };
}

// ── 6) 가계도 빠른 탐색(T09) ───────────────────────────
{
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
  outputs['lineage-search.json'] = {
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

// ── 쓰기/비교 ───────────────────────────────────────────
const texts = Object.entries(outputs).map(([file, value]) => [file, JSON.stringify(value) + '\n']);
const index = texts.map(([file, text]) => ({
  file,
  bytes: Buffer.byteLength(text),
  sha256: createHash('sha256').update(text).digest('hex'),
}));
texts.push(['index.json', JSON.stringify({ files: index }, null, 2) + '\n']);
let diffs = 0;
fs.mkdirSync(OUT, { recursive: true });
for (const [file, text] of texts) {
  const abs = path.join(OUT, file);
  if (!check) fs.writeFileSync(abs, text);
  else if (!fs.existsSync(abs) || fs.readFileSync(abs, 'utf8') !== text) {
    console.error(`다름: fixtures/golden/${file}`);
    diffs++;
  }
}
if (check && diffs) process.exit(1);
for (const f of index)
  console.log(`golden${check ? ' check' : ''}: ${f.file} ${(f.bytes / 1024).toFixed(1)}KB`);
