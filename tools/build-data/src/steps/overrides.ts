import type { KrOverride } from '@uma/schema/data';

type Target = KrOverride['target'];

/** 점 경로("dates.krDate")에 값을 넣는다. 없는 중간 경로는 오류(오타 방지). */
export function setPath(obj: Record<string, any>, dotted: string, value: unknown): void {
  const keys = dotted.split('.');
  let cur: any = obj;
  for (const k of keys.slice(0, -1)) {
    if (cur == null || typeof cur !== 'object' || !(k in cur))
      throw new Error(`없는 경로: ${dotted}`);
    cur = cur[k];
  }
  const last = keys[keys.length - 1]!;
  if (cur == null || typeof cur !== 'object' || !(last in cur))
    throw new Error(`없는 경로: ${dotted}`);
  cur[last] = value;
}

/** 한국판 오버라이드를 적용한다(DOM-08). 대상 목록에 없는 target은 건너뛴다. */
export function applyOverrides(
  overrides: readonly KrOverride[],
  lists: Partial<Record<Target, { id: string }[]>>,
  log: string[],
  /** 한국 날짜를 지웠을 때(미출시로 되돌림) 일본 날짜로 예상일을 다시 계산하는 함수 */
  estimate?: (jpDate: string) => string | null,
): number {
  let applied = 0;
  for (const o of overrides) {
    const list = lists[o.target];
    if (!list) continue;
    const item = list.find((x) => x.id === o.id);
    if (!item) throw new Error(`오버라이드 대상 없음: ${o.target} ${o.id}`);
    for (const [k, v] of Object.entries(o.set)) setPath(item as Record<string, any>, k, v);
    // 한국 날짜가 확정되면 예상일은 지운다(ServerDates 규칙)
    const dates = (item as { dates?: { krDate: string | null; krEstimated: string | null } }).dates;
    if (dates?.krDate && !('dates.krEstimated' in o.set)) dates.krEstimated = null;
    // 한국 날짜를 지우면(미출시) 격차 모델 예상일을 다시 채운다
    const jp = (dates as { jpDate?: string | null } | undefined)?.jpDate;
    if (
      dates &&
      'dates.krDate' in o.set &&
      !dates.krDate &&
      !('dates.krEstimated' in o.set) &&
      estimate &&
      jp
    )
      dates.krEstimated = estimate(jp);
    // 대회 상태는 날짜에서 정해진다
    if (o.target === 'competition' && dates && !('status' in o.set)) {
      (item as { status?: string }).status = dates.krDate ? 'confirmed' : 'estimated';
    }
    log.push(
      `오버라이드 적용: ${o.target} ${o.id} (${Object.keys(o.set).join(', ')}) — ${o.reason}`,
    );
    applied++;
  }
  return applied;
}
