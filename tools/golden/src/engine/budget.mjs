import { pick, rng } from '../../../../fixtures/shared/random.mjs';
import { data, legacy } from '../lib/legacy.mjs';
import { meta, round } from './common.mjs';

/** optimizePurchases 결과(실패하면 오류 문구)를 기준값 모양으로 */
function purchase(optimizePurchases, rows, budget) {
  try {
    const res = optimizePurchases(rows, budget);
    return {
      ok: true,
      ids: res.items.map((x) => x.id).sort(),
      cost: res.cost,
      value: round(res.value),
      remaining: res.remaining,
    };
  } catch (e) {
    return { ok: false, error: String(e.message) };
  }
}

/** MCKP(스킬 포인트 구입 최적화): 무작위 행 */
export async function budgetCases() {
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
    const expected = purchase(
      optimizePurchases,
      rows.map((x) => ({ ...x })),
      budget,
    );
    cases.push({ budget, rows, expected });
  }
  return {
    meta: meta('스킬 구입 최적화(MCKP)', 'skill-budget-engine.js optimizePurchases(rows, budget)'),
    notes: [
      '같은 group은 하나만 구입(계열 배타), required는 반드시 포함, value=null은 가치 미상, reason이 있으면 제외 대상',
    ],
    cases,
  };
}

/** 구입장 전 과정(한신 2200, 실제 스킬·마신차) — T13 */
export async function hanshinBudgetCases() {
  const skillsDb = data('skills.json');
  const { events } = data('events.json');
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
      const expected = purchase(optimizePurchases, prepared, budget);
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
  return {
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
