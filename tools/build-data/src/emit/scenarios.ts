import * as S from '@uma/schema/data';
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
