/** 출처와 겹침에 쓰는 데이터(카드·서포트·시나리오·스킬 계열). 개체 화면을 열 때만 읽는다 */
import { signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import type { CatalogView } from '@uma/data';
import { buildSkillIndex } from '@uma/domain/skills';
import type { TrainingScenario } from '@uma/schema/data';
import { data } from '../data.ts';
import type { OriginLookups } from './model.ts';

const log = createLogger('factors');

export interface OriginData extends OriginLookups {
  view: CatalogView;
  scenarios: readonly TrainingScenario[];
}

export const originData = signal<OriginData | null>(null);
export const originDataFailed = signal(false);

let loading: Promise<void> | null = null;
export function loadOriginData(): Promise<void> {
  loading ??= Promise.all([
    data().catalog(),
    data().load('skillIndex'),
    // 상세는 약점 스킬을 가르는 데 쓴다. 없으면 약점이 '빼도 됨'으로 나올 수 있어 못 읽으면 실패로 본다
    data().load('skillDetails'),
    data().load('scenarios'),
    data().load('scenarioSkills'),
  ])
    .then(([view, index, details, scenarios, table]) => {
      const scenarioSkills = new Map<string, string[]>();
      for (const { scenarioId, skillId } of table.items)
        scenarioSkills.set(scenarioId, [...(scenarioSkills.get(scenarioId) ?? []), skillId]);
      originData.value = {
        view,
        scenarios: scenarios.items,
        card: (id) => view.card(id),
        support: (id) => view.support(id),
        index: buildSkillIndex(index, details),
        scenarioSkills,
      };
      originDataFailed.value = false;
    })
    .catch((e: unknown) => {
      log.error('카드 데이터를 불러오지 못했습니다', e);
      loading = null;
      originDataFailed.value = true;
    });
  return loading;
}
