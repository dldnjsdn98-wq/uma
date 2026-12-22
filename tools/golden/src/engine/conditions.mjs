import { data, legacy } from '../lib/legacy.mjs';
import { meta } from './common.mjs';

/** 조건 판정(대회·각질 정적 판정) */
export async function conditionCases() {
  const skillsDb = data('skills.json');
  const { events } = data('events.json');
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
  return {
    meta: meta('스킬 조건 판정', 'recommendation-engine.js compatibility(skill, event, style)'),
    notes: [
      'results[i]는 skillIds[i]의 판정: V=적합, X=부적합, B=대회 금지, U=조건 데이터 없음(적합 처리), u=모르는 조건 키 포함(부적합)',
      '입력 스킬 조건은 legacy/dist/data/skills.json의 conditions, 대회는 events.json',
    ],
    skillIds: ids,
    cases,
  };
}
