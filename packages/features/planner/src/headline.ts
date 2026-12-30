import type { SearchView } from './search.ts';
import { m } from './messages.ts';

export interface HeadlineInput {
  /** 최종 주자 이름. 정하지 않았으면 null */
  runner: string | null;
  search: Pick<SearchView, 'running' | 'end'> | null;
  /** 보고 있는 안. 결과가 없으면 null */
  plan: { targets: number; covered: number; affinity: number } | null;
  /** 부모·조부모 6칸 가운데 채울 수 있는데 빈 칸 */
  empty: number;
}

/** 화면의 문장 제목(docs/05 4장): 지금 할 일이나 찾은 결과를 말한다. 순수 */
export function headline({ runner, search, plan, empty }: HeadlineInput): string {
  const h = m.headline;
  if (!runner) return h.noRunner;
  if (search?.running) return plan ? h.improving : h.searching;
  // 입력이 바뀌어 버린 결과는 말하지 않는다
  if (search && search.end !== 'changed') {
    if (!plan) return search.end === 'error' || search.end === 'cancelled' ? h.stopped : h.notFound;
    return plan.covered ? h.covered(plan.targets, plan.covered) : h.affinity(plan.affinity);
  }
  if (empty === 6) return h.start(runner);
  return empty ? h.empty(empty) : h.full(runner);
}
