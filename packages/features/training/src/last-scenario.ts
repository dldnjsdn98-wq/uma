/** 지난번 육성의 시나리오 id. 시작 화면에서 읽은 글자는 자료의 이름과 뚜렷이 맞을 때만 쓴다. 없으면 null */
import { matchScenario } from '@uma/domain/training';
import type { TrainingScenario } from '@uma/schema/data';
import type { TrainingSessionRecord } from './store.ts';

export function lastScenario(
  records: readonly Pick<TrainingSessionRecord, 'createdAt' | 'log'>[],
  scenarios: readonly TrainingScenario[],
): string | null {
  const recent = [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const { log } of recent) {
    // 정한 것 → 읽은 것 → 그때도 미리 채운 것
    for (const kind of ['deck', 'deck-seen', 'scenario-guess'] as const) {
      const names = log.flatMap((e) =>
        e.kind !== kind ? [] : ((e.kind === 'scenario-guess' ? e.scenario : e.deck.scenario) ?? []),
      );
      const last = names.at(-1);
      // 읽은 글자는 육성 상태와 같은 방법으로 맞춘다(한두 글자를 잘못 읽어도 찾는다)
      const id = last && matchScenario(last, scenarios)?.id;
      if (id) return id;
    }
  }
  return null;
}
