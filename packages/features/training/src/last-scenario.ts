/** 지난번 육성의 시나리오 id. 시작 화면에서 읽은 글자는 자료의 이름과 확실히 맞을 때만 쓴다. 없으면 null */
import { resolveScenario } from '@uma/domain/training';
import type { TrainingScenario } from '@uma/schema/data';
import type { TrainingSessionRecord } from './store.ts';

export function lastScenario(
  records: readonly Pick<TrainingSessionRecord, 'createdAt' | 'log'>[],
  scenarios: readonly TrainingScenario[],
): string | null {
  const recent = [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const { log } of recent) {
    // 사용자가 정한 것이 읽은 것보다 먼저다
    for (const kind of ['deck', 'deck-seen'] as const) {
      const e = log.findLast((x) => x.kind === kind && 'deck' in x && !!x.deck.scenario);
      const id = e && 'deck' in e ? resolveScenario(e.deck.scenario, scenarios)?.id : undefined;
      if (id) return id;
    }
  }
  return null;
}
