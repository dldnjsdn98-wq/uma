/**
 * 정해진 때에 꼭 오는 이벤트(평가회, 연말 레이스, 육성 끝)로 앞으로 들어올 것(TRN-13). 값과 출처는 `scenarios/`의 파일마다 있다.
 * 이벤트는 그 턴의 행동 뒤에 온다. 선택지로 고르는 것(신년)과 이겨야 받는 것은 넣지 않는다
 */
import { HALF_FROM } from './limits.ts';
import { styleOf } from './scenario.ts';

/** 시나리오와 턴을 모르면 빈 목록 */
const ahead = (scenarioId: string | null | undefined, turn: number | undefined) =>
  scenarioId && turn && turn > 0
    ? (styleOf(scenarioId)?.fixed ?? []).filter((e) => e.turn >= turn)
    : [];

/**
 * 목표가 target인 스탯에 앞으로 적어도 들어올 양. 1200을 넘은 스탯은 절반만 오르는데 언제 넘을지 몰라, 목표가 1200보다 높으면
 * 모두 절반으로 센다
 */
export const comingStat = (
  scenarioId: string | null | undefined,
  turn: number | undefined,
  target: number,
): number =>
  ahead(scenarioId, turn).reduce(
    (sum, e) => sum + (target > HALF_FROM ? Math.floor(e.stats / 2) : e.stats),
    0,
  );

export const comingPt = (scenarioId: string | null | undefined, turn: number | undefined): number =>
  ahead(scenarioId, turn).reduce((sum, e) => sum + e.skillPt, 0);

/** 이번 턴의 행동 바로 뒤에 회복하는 체력. 없으면 0 */
export const energyAfter = (scenarioId: string | null, turn: number): number =>
  ahead(scenarioId, turn).find((e) => e.turn === turn)?.energy ?? 0;
