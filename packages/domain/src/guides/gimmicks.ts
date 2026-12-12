/**
 * 시나리오 기믹 공략(GDE-04) 순수 판정. 공략 화면("시나리오" 탭)과 육성 도우미(TRN-08, T15)가 같이 쓴다.
 * - gimmicksFor: 시나리오 id → 기믹 목록(시점 순)
 * - activeGimmicks: (시나리오, 지금 턴·화면) → 지금 해당하는 기믹. 시나리오를 모르면 빈 목록(아무것도 띄우지 않는다)
 */
import type { GimmickTiming, ScenarioGimmick } from '@uma/schema/data';

/**
 * 지금 육성 위치. turn = 육성 턴 번호(1~72, 파이널즈 73~, `parseTrainingDate`의 turn — HUD의 '남은 턴'은
 * 다음 목표까지라 쓰지 않는다), screen = 인식한 화면 종류(`@uma/schema/capture` SCREEN_KINDS 등)
 */
export interface GimmickMoment {
  scenarioId: string | null;
  turn?: number | null;
  screen?: string | null;
}

/** 시점 정렬 키: 턴 기믹은 시작 턴 순, 화면 기믹은 턴 기믹 뒤(이름순) */
function timingOrder(t: GimmickTiming): number {
  return t.kind === 'turns' ? t.from * 100 + t.to : 100_000;
}

/** 시나리오의 기믹을 시점 순으로 */
export function gimmicksFor(
  items: readonly ScenarioGimmick[],
  scenarioId: string | null,
): ScenarioGimmick[] {
  if (!scenarioId) return [];
  return items
    .filter((g) => g.scenarioId === scenarioId)
    .sort(
      (a, b) =>
        timingOrder(a.timing) - timingOrder(b.timing) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}

/** 지금 해당하는 기믹(턴 범위 안이거나 같은 화면). 시나리오를 모르면 빈 목록 */
export function activeGimmicks(
  items: readonly ScenarioGimmick[],
  at: GimmickMoment,
): ScenarioGimmick[] {
  return gimmicksFor(items, at.scenarioId).filter((g) =>
    g.timing.kind === 'turns'
      ? at.turn != null && at.turn >= g.timing.from && at.turn <= g.timing.to
      : at.screen != null && at.screen === g.timing.screen,
  );
}

const YEARS = ['주니어', '클래식', '시니어'] as const;

/** 턴 번호 → '클래식 7월 전반'(73~ = '파이널즈') */
export function turnLabel(turn: number): string {
  if (turn > 72) return '파이널즈';
  const i = turn - 1;
  const year = YEARS[Math.floor(i / 24)] ?? '';
  const month = Math.floor((i % 24) / 2) + 1;
  return `${year} ${month}월 ${i % 2 === 0 ? '전반' : '후반'}`;
}

/** 시점 표시: 턴 범위는 '클래식 7월 전반 ~ 8월 후반', 화면은 null(화면 이름은 기능이 붙인다) */
export function timingLabel(t: GimmickTiming): string | null {
  if (t.kind !== 'turns') return null;
  const from = turnLabel(t.from);
  if (t.from === t.to) return from;
  const to = turnLabel(t.to);
  const [fy] = from.split(' ');
  const [ty] = to.split(' ');
  return `${from} ~ ${fy === ty ? to.slice(ty!.length + 1) : to}`;
}

/** 확인 날짜가 오래됐는지("확인 필요"): 오늘보다 staleDays일 넘게 지났거나, 그 뒤 한국 서버 패치가 있었으면 */
export const GIMMICK_STALE_DAYS = 120;
export function isGimmickStale(
  checkedAt: string,
  today: string,
  opts: { staleDays?: number; lastPatch?: string | null } = {},
): boolean {
  if (opts.lastPatch && checkedAt < opts.lastPatch) return true;
  const day = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
  return day(today) - day(checkedAt) > (opts.staleDays ?? GIMMICK_STALE_DAYS);
}
