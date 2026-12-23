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
    // 상세는 약점 스킬을 가르는 데만 쓴다. 못 읽으면 이름이 ×로 끝나는 것만 뺀다
    data()
      .load('skillDetails')
      .catch(() => undefined),
    data().load('scenarios'),
  ])
    .then(([view, index, details, scenarios]) => {
      originData.value = {
        view,
        scenarios: scenarios.items,
        card: (id) => view.card(id),
        support: (id) => view.support(id),
        index: buildSkillIndex(index, details),
        // 시나리오 전용 스킬 표는 T01이 만든다(T12b). 그 전에는 비어 있어 '시나리오' 출처가 나오지 않는다
        scenarioSkills: new Map(),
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
