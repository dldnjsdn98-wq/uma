/**
 * TRN-04 육성 이벤트(한국어 이벤트명·선택지·보상, 카드별 스킬 힌트).
 *
 * 출처: 인벤 이벤트 선택지 검색기(`--source inven`, T01b) → sources/training-events-kr/ → build가 events/**로 변환.
 * legacy 일본어 수집본(서포트 이벤트)은 별도 초안을 만들지 않고 `jpRef` 연결에만 쓴다(./inven/normalize.ts).
 */
import type { CollectOptions } from './types';

export async function collectTrainingEvents({
  out,
  source = 'inven',
  refresh,
  refreshAll,
  offline,
}: CollectOptions): Promise<void> {
  if (source !== 'inven') throw new Error(`알 수 없는 --source: ${source} (inven)`);
  const { collectInvenEvents } = await import('./inven/index');
  return collectInvenEvents({ refresh, refreshAll, offline, outDir: out });
}
