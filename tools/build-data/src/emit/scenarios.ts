import * as S from '@uma/schema/data';
import type { SkillIndexItem } from '@uma/schema/data';
import { cmpStr } from '../util';
import { source, type BuildContext } from './context';

/** 육성 시나리오(T15 TRN-01): 손으로 정리한 원본 그대로, 출처는 meta.sources */
export function emitScenarios({ emit }: BuildContext): void {
  const scenarioSrc = source('scenarios.json');
  emit(
    'scenarios.json',
    S.ScenariosFile,
    {
      schemaVersion: 1,
      meta: { sources: scenarioSrc.sources, notes: [scenarioSrc.note] },
      items: [...scenarioSrc.items].sort((a: any, b: any) => a.order - b.order),
    },
    { pretty: true },
  );
}

/** 시나리오 스킬(T12b FAC-12): 손으로 정리한 원본. 스킬·시나리오·근거 이름이 맞지 않으면 멈춘다 */
export function emitScenarioSkills(
  { emit }: BuildContext,
  skills: readonly SkillIndexItem[],
): void {
  const src = source('scenario-skills.json');
  const scenarios = new Set(source('scenarios.json').items.map((s: any) => s.id));
  const sources = new Set(src.sources.map((s: any) => s.name));
  const factors = new Set(skills.filter((s) => s.factorEligible).map((s) => s.id));
  const seen = new Set<string>();
  for (const { skillId, scenarioId, evidence } of src.items) {
    const fail = (why: string) => new Error(`scenario-skills ${skillId}: ${why}`);
    if (!factors.has(skillId)) throw fail('인자가 되는 스킬이 아님');
    if (!scenarios.has(scenarioId)) throw fail(`시나리오 ${scenarioId} 없음`);
    if (seen.has(`${skillId}/${scenarioId}`)) throw fail('중복');
    seen.add(`${skillId}/${scenarioId}`);
    const unknown = evidence.filter((e: string) => !sources.has(e));
    if (unknown.length) throw fail(`출처 없음: ${unknown.join(', ')}`);
  }
  emit(
    'scenario-skills.json',
    S.ScenarioSkillsFile,
    {
      schemaVersion: 1,
      meta: { sources: src.sources, notes: [src.note] },
      items: [...src.items].sort((a: any, b: any) => cmpStr(a.skillId, b.skillId)),
    },
    { pretty: true },
  );
}
