/**
 * 무인도에 어서오세요: 건설 Pt와 평가회까지 남은 턴을 읽은 그대로 보인다. 못 채우면 무엇을 잃는지는
 * 근거를 확인하지 못해 말하지 않는다. 값의 근거는 게임 화면이다(docs/reviews/2026-12-24-APK130-실기기-점검.md)
 */
import type { StatName } from '../../training/index.ts';
import {
  ONE_TICKET_LAST_TURN,
  SPECIAL_FRIENDS,
  SPECIAL_FRIENDS_BEFORE_EVAL,
  LAST_TURN_BEFORE_CAMP,
} from '../limits.ts';
import type { Advice, AdviceInput, ScenarioStyle, TrainingMenuRead, TurnChoice } from '../types.ts';

/**
 * 팬 수 기준은 GameTora https://gametora.com/umamusume/design-your-island (2026-12-25 확인). 나머지는 `limits.ts`의 [무인도] 영상:
 * 우정 훈련이 적을 때는 스킬 Pt가 적은 훈련보다 레이스가 낫다 [H 3:56], 건설 Pt는 훈련·레이스로 얻고 휴식으로는 얻지 못한다 [G 7:42].
 * '적을 때'의 수는 말하지 않아, 눌러 본 훈련에 우정·쌓기·핵심 힌트가 하나도 없을 때로 본다
 */
export const island: ScenarioStyle = { weakRace: 'Pre-OP', restBuildsNothing: true, fans: true };

export interface IslandGain {
  stat: StatName;
  /** 건설 Pt 상승량 */
  gain: number | null;
  /** 이 훈련을 한 뒤 goal까지 남는 Pt. 0 = 이 훈련으로 닿음 */
  left: number | null;
  /** ticket = 첫 섬 특훈권(파란 줄), plan = 계획 완성(분홍 줄). 훈련이 파란 선을 넘으면 그 훈련만 plan이다 */
  goal: 'ticket' | 'plan' | null;
}

export interface IslandPlan {
  kind: 'island';
  /** 눌러 본 훈련마다 */
  gains: IslandGain[];
  /** 이미 계획을 채움(`계획 달성!`) */
  done: boolean;
  /** 평가회까지 남은 턴. 훈련마다 다르게 읽혔으면 어느 것이 맞는지 몰라 null */
  evalTurns: number | null;
}

export function islandPlan(menus: readonly TrainingMenuRead[]): IslandPlan | null {
  const reads = menus.flatMap((r) => (r.island ? [{ stat: r.selected, ...r.island }] : []));
  const gains = reads.flatMap(({ stat, gain, left, goal = null }) =>
    gain != null || (left === 0 && goal) ? [{ stat, gain, left, goal }] : [],
  );
  const turns = new Set(reads.flatMap((r) => r.evalTurns ?? []));
  const evalTurns = turns.size === 1 ? [...turns][0]! : null;
  // 건설 Pt는 훈련을 해야 오르므로 한 턴 안에서는 어느 훈련을 눌러도 같다
  const done = reads.some((r) => r.done);
  return gains.length || done || evalTurns != null
    ? { kind: 'island', gains, done, evalTurns }
    : null;
}

/** 눌러 본 훈련 가운데 가장 많이 오르는 양으로 매 턴 지을 때 goal까지 걸리는 턴. 모르면 null */
function turnsTo(goal: 'ticket' | 'plan', { gains }: IslandPlan): number | null {
  // 남은 양은 goal이 같은 훈련끼리만 견준다
  const same = gains.filter((g) => g.goal === goal);
  if (same.some((g) => g.left === 0)) return 1;
  const rest = same.flatMap((g) => (g.gain != null && g.left != null ? [g.gain + g.left] : []));
  const best = Math.max(0, ...gains.map((g) => g.gain ?? 0));
  return rest.length && best > 0 ? Math.ceil(Math.max(...rest) / best) : null;
}

/**
 * 평가회 전에 계획을 채울 여유가 없음. 몇 턴 전부터라는 수는 근거가 없어, 화면의 값으로 걸리는 턴을 세어 견준다. 완성까지
 * 남은 양을 모르면 특훈권까지로 견준다: 완성은 그보다 멀어서, 특훈권까지도 빠듯하면 계획은 더 빠듯하다
 */
export const islandDeadline = (i: AdviceInput): Extract<Advice, { kind: 'island-plan' }> | null => {
  const plan = i.turn ? islandPlan(i.menus ?? []) : null;
  if (!plan || plan.done || plan.evalTurns == null) return null;
  const toPlan = turnsTo('plan', plan);
  const need = toPlan ?? turnsTo('ticket', plan);
  if (need == null || need < plan.evalTurns) return null;
  const fills = plan.gains.filter((g) => g.goal === 'plan' && g.left === 0).map((g) => g.stat);
  const pace = need > plan.evalTurns ? 'short' : toPlan != null ? 'exact' : 'ticket';
  return { kind: 'island-plan', evalTurns: plan.evalTurns, fills, pace };
};

/**
 * 섬 특훈을 쓸 때(근거는 `limits.ts`의 [무인도]). 바다의 집을 짓기 전에는 아끼지 않는다지만 지었는지 화면으로 알 수 없어 넣지 않는다
 * @param pressed 눌러 본 훈련의 가장 많은 우정 서포트. 섬 특훈보다 많으면 그 훈련이 먼저다. 우정을 껐으면 null이고, 우정을
 *   이유로 권하지 않는다
 */
export function islandSpecial(
  i: AdviceInput,
  pressed: number | null,
): Extract<TurnChoice, { kind: 'special' }> | null {
  const { turn = 0, turnsLeft = null } = i.turn ?? {};
  if (turn <= 0) return null;
  // 단추는 어느 훈련을 눌러도 같다. 나중에 읽은 것이 맞고, 못 읽은 칸만 앞에서 채운다
  const seen = (i.menus ?? []).flatMap((r) => r.islandSpecial ?? []);
  if (seen.at(-1)?.state !== 'ready') return null;
  const friends = seen.findLast((x) => x.friends != null)?.friends ?? null;
  const hint = seen.findLast((x) => x.hint != null)?.hint === true;
  const base = { kind: 'special' as const, friends, hint };
  const plan = islandPlan(i.menus ?? []);
  const evalTurns = plan?.evalTurns ?? null;
  const next = plan && !plan.done ? (turnsTo('ticket', plan) ?? turnsTo('plan', plan)) : null;
  // 평가회가 먼저 오면 이 계획에서는 다음 특훈권에 닿지 못한다
  const soon = turn <= ONE_TICKET_LAST_TURN && next != null && next <= Math.min(2, evalTurns ?? 2);
  // 다음 턴이 레이스 날이면 이번이 마지막이다
  const lastTurn = (t: number) => turn === t || (turn === t - 1 && turnsLeft === 1);
  const lastBeforeCamp = lastTurn(LAST_TURN_BEFORE_CAMP);
  const enough = pressed != null && friends != null && friends >= SPECIAL_FRIENDS;
  // 평가회 직전에 계획을 이미 채웠으면 다음 계획에 쓰고, 시니어 합숙 전에는 한 장 남긴다
  const wait =
    ((!!plan?.done && evalTurns === 1) || lastTurn(ONE_TICKET_LAST_TURN)) &&
    (friends ?? 0) < SPECIAL_FRIENDS_BEFORE_EVAL;
  // 때가 있는 것이 우정 수보다 급한 이유다
  if (lastBeforeCamp) return { ...base, why: 'camp' };
  if (soon) return { ...base, why: 'expiring' };
  if (!enough) return null;
  return { ...base, why: friends >= pressed && !wait ? 'friendship' : 'spare' };
}
