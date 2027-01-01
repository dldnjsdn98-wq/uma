/**
 * 무인도에 어서오세요: 건설 Pt와 평가회까지 남은 턴을 읽은 그대로 보인다. 못 채우면 무엇을 잃는지는
 * 근거를 확인하지 못해 말하지 않는다. 값의 근거는 게임 화면이다(docs/reviews/2026-12-24-APK130-실기기-점검.md)
 */
import { DEBUT_TURN, type StatName } from '../../training/index.ts';
import { opensFriendship } from '../bond.ts';
import {
  BIGGER_GAIN,
  BOOK_PT,
  END_TURN,
  DOOMED_FRIENDS,
  EXPIRING_FRIENDS_JUNIOR,
  GOAL_RACE_PT,
  JUNIOR_LAST_TURN,
  LAST_YEAR_TURN,
  LEFTOVER_FRIENDS,
  LEFTOVER_FROM_TURN,
  LAST_CAMP_FAIL,
  LOW_TRAINING_PT,
  ONE_TICKET_LAST_TURN,
  OUTING_FROM_TURN,
  SAVE_FROM_TURN,
  SPECIAL_FRIENDS,
  LAST_TURN_BEFORE_CAMP,
} from '../limits.ts';
import type {
  Advice,
  AdviceInput,
  AdviceTurn,
  FixedEvent,
  ScenarioStyle,
  TrainingMenuRead,
  TurnChoice,
} from '../types.ts';

/**
 * 평가회 다섯 번과 육성 끝의 이벤트. [실황] 떼어 둔 것까지 58편에서 센 값이다(값만 세고 규칙과 견주지 않았다). 값을 읽은 평가회에서 Pt는
 * 60·120·150·200·300(회마다 30~56편), 스탯은 10·15·20·25·35로 같고, 끝의 Pt 540은 58편 모두 같다. 체력은 가득 차지 않은 때의 흔한 값이다.
 * 계획을 못 채웠거나 결승에서 졌을 때는 자료가 없어 모른다. 파이널 레이스마다의 상승(14)은 이겨야 받는 것이라 넣지 않는다
 */
const FIXED: readonly FixedEvent[] = [
  { turn: 12, stats: 10, skillPt: 60, energy: 20 },
  { turn: 24, stats: 15, skillPt: 120, energy: 20 },
  { turn: 36, stats: 20, skillPt: 150, energy: 25 },
  { turn: 48, stats: 25, skillPt: 200, energy: 25 },
  { turn: 60, stats: 35, skillPt: 300, energy: 30 },
  { turn: END_TURN, stats: 55, skillPt: 540 },
];

/**
 * 팬 수 기준은 GameTora https://gametora.com/umamusume/design-your-island (2026-12-25 확인). 나머지는 `limits.ts`의 [무인도] 영상:
 * 우정 훈련이 적을 때는 스킬 Pt가 적은 훈련보다 레이스가 낫다 [H 3:56], 건설 Pt는 훈련·레이스로 얻고 휴식으로는 얻지 못한다 [G 7:42].
 * '적을 때'의 수는 말하지 않아, 눌러 본 훈련에 우정·쌓기·핵심 힌트가 하나도 없을 때로 본다. 파이널즈가 섬 합숙이라 외출이 따로 없는 것은
 * 독립 검수의 지적이다(2027-01-02, D495). 그 화면의 캡처는 아직 없다
 */
export const island: ScenarioStyle = {
  fixed: FIXED,
  finalsCamp: true,
  lastCampFail: LAST_CAMP_FAIL,
  weakRace: 'Pre-OP',
  biggerGain: BIGGER_GAIN,
  bondFirst: true,
  raceUnderPt: LOW_TRAINING_PT,
  outingFrom: OUTING_FROM_TURN,
  restBuildsNothing: true,
  fans: true,
};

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

/** 계획을 평가하는 턴. 그 턴의 행동까지 마친 뒤에 평가회가 온다 */
const isEvalTurn = (turn: number) => turn !== END_TURN && FIXED.some((e) => e.turn === turn);

/**
 * @param turn 주면 메인에서 읽은 달성과 평가회 턴을 함께 본다. 평가회 턴에는 남은 턴이 화면에 없다: 0으로 둔다
 */
export function islandPlan(
  menus: readonly TrainingMenuRead[],
  turn?: Pick<AdviceTurn, 'turn' | 'islandMain'> | null,
): IslandPlan | null {
  const plan = readPlan(menus);
  if (!plan || !turn) return plan;
  return {
    ...plan,
    done: plan.done || !!turn.islandMain?.done,
    evalTurns: isEvalTurn(turn.turn) ? 0 : plan.evalTurns,
  };
}

/** 눌러 본 훈련의 계획. 메뉴에서 못 읽었어도 메인에서 달성을 읽었으면 달성이다: 다음 특훈권도, 채울 것도 없다 */
function planOf({ menus, turn }: AdviceInput): IslandPlan | null {
  const plan = readPlan(menus ?? []);
  return plan && turn?.islandMain?.done ? { ...plan, done: true } : plan;
}

function readPlan(menus: readonly TrainingMenuRead[]): IslandPlan | null {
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

/**
 * 새 건설 계획을 이미 골랐는지: 발전 Pt나 평가회까지 남은 턴이 하나라도 보이면 계획이 있다. 평가회 턴에 보이는 것은 지난 계획이다.
 * menus는 이 턴에 눌러 본 것만 준다: 앞 턴의 것이면 지난 계획의 값이다. [실황] 47편에서 다음 계획의 발전 Pt는
 * 평가회 바로 다음 턴(첫 계획은 3턴)에 보인다
 */
export function buildPlanChosen(
  turn: Pick<AdviceTurn, 'turn' | 'islandMain'> | null,
  menus: readonly TrainingMenuRead[],
): boolean {
  if (!turn || isEvalTurn(turn.turn)) return false;
  const shown = (
    x: Pick<IslandGain, 'left'> & { goal?: IslandGain['goal']; done?: boolean | null },
  ) => x.goal != null || x.left != null || !!x.done;
  if (turn.islandMain && shown(turn.islandMain)) return true;
  // 0턴은 지난 계획의 평가회다
  return menus.some(({ island: x }) => !!x && (shown(x) || x.gain != null || !!x.evalTurns));
}

/** 지금 goal까지 남은 발전 Pt. 둘 이상 눌러 봤고, 어느 훈련으로 세어도 같을 때만 안다 */
export function islandLeft(
  gains: readonly IslandGain[],
): { pt: number; goal: 'ticket' | 'plan' } | null {
  const goal = gains[0]?.goal;
  if (gains.length < 2 || !goal) return null;
  const sums = new Set<number>();
  for (const g of gains) {
    if (g.goal !== goal || g.gain == null || g.left == null) return null;
    if (g.left > 0) sums.add(g.gain + g.left);
  }
  const [pt] = sums;
  // 이번에 닿는 훈련(0)은 얼마나 넘는지 모른다
  if (sums.size !== 1 || gains.some((g) => g.left === 0 && g.gain! < pt!)) return null;
  return { pt: pt!, goal };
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
 * 남은 양을 모르면 특훈권까지로 견준다: 완성은 그보다 멀어서, 특훈권까지도 빠듯하면 계획은 더 빠듯하다.
 * 평가회 턴에는 이번에 채우는 훈련이 있을 때만 말한다: 채우지 못하면 할 수 있는 것이 없다.
 * 무인도가 아니거나 실전(레이스만 할 수 있는 날)이면 메뉴의 값은 남아 있는 것이라 말하지 않는다
 */
export const islandDeadline = (i: AdviceInput): Extract<Advice, { kind: 'island-plan' }> | null => {
  if (i.scenarioId !== 'mujinto' || !i.turn || i.turn.turnsLeft === 0) return null;
  const plan = islandPlan(i.menus ?? [], i.turn);
  if (!plan || plan.done || plan.evalTurns == null) return null;
  const last = plan.evalTurns === 0;
  const toPlan = turnsTo('plan', plan);
  const need = toPlan ?? turnsTo('ticket', plan);
  if (need == null || need < plan.evalTurns) return null;
  const fills = plan.gains.filter((g) => g.goal === 'plan' && g.left === 0).map((g) => g.stat);
  if (last && !fills.length) return null;
  const pace = !last && need > plan.evalTurns ? 'short' : toPlan != null ? 'exact' : 'ticket';
  return { kind: 'island-plan', evalTurns: plan.evalTurns, fills, pace };
};

/** 섬 특훈을 할 수 있음(밝은 단추). 나중에 읽은 것이 맞다 */
export const islandReady = (i: AdviceInput): boolean =>
  (i.menus ?? []).flatMap((r) => r.islandSpecial ?? []).at(-1)?.state === 'ready';

/** 아직 첫 특훈권(파란 줄) 앞이라고 읽었는지. 메인의 줄이 확실하고, 없으면 눌러 본 훈련 하나라도 파란 줄을 가리키는지 본다 */
function beforeTicket(i: AdviceInput): boolean {
  const main = i.turn?.islandMain?.goal;
  if (main) return main === 'ticket';
  return (i.menus ?? []).some((r) => r.island?.goal === 'ticket');
}

/**
 * 목표의 마지막 날이 레이스 하나로 정해져 있는지("킨코상에서 3착 이내", "○○에 출전"). 팬을 모으거나 여러 번 이기는 목표의 날에는 레이스가
 * 정해져 있지 않아 섬 특훈도 할 수 있다. 어느 쪽인지 글자로 모르면 그날이 육성마의 팬 수 목표인지로 보고, 그것도 모르면 아니라고 한다
 */
function isRaceGoal({ turn, fanGoals }: AdviceInput): boolean {
  const { text = null, fansLeft = null } = turn?.goal ?? {};
  // '재팬컵'은 레이스다
  const open = /^\s*팬|명\s*모|모은다|\d\s*[회번승]|레이스(에서|에)/;
  if (fansLeft != null || (text && open.test(text))) return false;
  if (text && /에서\s*\d+\s*착|에\s*출전/.test(text)) return true;
  return !!fanGoals && !fanGoals.some((g) => g.turn === (turn?.turn ?? 0) + 1);
}

/** 다음 턴이 목표 레이스이면 거기서 오를 건설 Pt. 아니거나 그 전에 평가회가 와서 새 계획이 시작되면 0. 데뷔 전의 규칙은 따로 있다 */
function goalRacePt(i: AdviceInput): number {
  const { turn } = i;
  if (turn?.turnsLeft !== 1 || turn.turn <= DEBUT_TURN || turn.turn > ONE_TICKET_LAST_TURN)
    return 0;
  return !isRaceGoal(i) || FIXED.some((e) => e.turn === turn.turn) ? 0 : GOAL_RACE_PT;
}

/** 지금 다음 특훈권까지 남은 건설 Pt. 채웠거나 모르면 null */
function ptToTicket(i: AdviceInput): number | null {
  const main = i.turn?.islandMain;
  if (main?.done) return null;
  if (main?.goal && main.left != null) return main.left;
  // 훈련의 남은 양은 그 훈련을 한 뒤의 것이다. 이번에 닿는 훈련(0)은 얼마나 넘는지 모른다
  const reads = (i.menus ?? []).flatMap(({ island: x }) =>
    x?.goal && !x.done && x.gain != null && x.left ? [x.gain + x.left] : [],
  );
  return reads.length ? Math.min(...reads) : null;
}

/**
 * 다음 턴의 목표 레이스로 다음 특훈권에 닿아 지금 가진 것이 버려지는지(D397). 그날에는 섬 특훈을 할 수 없다. any = 이번 턴에 무엇을
 * 하든, training = 건설 Pt가 가장 많이 오르는 훈련을 하면
 */
function raceTakes(i: AdviceInput): 'any' | 'training' | null {
  const pt = goalRacePt(i);
  if (!pt || i.turn?.islandMain?.done) return null;
  const now = ptToTicket(i);
  if (now != null && now <= pt) return 'any';
  const [most] = (i.menus ?? [])
    .flatMap(({ island: x }) => (x?.goal && !x.done && x.gain != null ? [x] : []))
    .sort((a, b) => b.gain! - a.gain!);
  return most?.left && most.left <= pt ? 'training' : null;
}

/**
 * 이 훈련을 하면 다음 특훈권(게이지의 절반이나 끝)에 닿아 지금 가진 특훈권이 버려짐. 게임이 '보유하고 있는 섬 특훈권이 만료됩니다'라고
 * 묻는 때와 같다(D370). race = 이 훈련으로는 닿지 않지만 다음 턴의 목표 레이스로 닿음(D397)
 */
export function islandWastes(i: AdviceInput, stat: StatName): true | 'race' | null {
  const { turn = 0, islandMain } = i.turn ?? {};
  if (turn <= 0 || turn > ONE_TICKET_LAST_TURN || !islandReady(i) || islandMain?.done) return null;
  const read = (i.menus ?? []).findLast((r) => r.selected === stat && r.island)?.island;
  if (!read || read.done || !read.goal) return null;
  // 파란 선을 넘는 훈련은 화면에 완성까지 남은 양이 보인다
  if (read.left === 0 || (read.goal === 'plan' && beforeTicket(i))) return true;
  return read.left != null && read.left <= goalRacePt(i) ? 'race' : null;
}

/** 레이스로 다음 특훈권에 닿아 지금 가진 것이 버려지는지(D385). 뜻은 `TurnChoice.ticket`. 아니면 null */
export function islandRaceWastes(i: AdviceInput): true | 'sure' | 'if' | null {
  const { turn = 0, islandMain: main } = i.turn ?? {};
  if (turn <= 0 || turn > ONE_TICKET_LAST_TURN || lastTurnBefore(i, LAST_TURN_BEFORE_CAMP))
    return null;
  const state = (i.menus ?? []).flatMap((r) => r.islandSpecial ?? []).at(-1)?.state;
  // 없거나(none) 아직 열리지 않았으면(locked) 버려질 것이 없다
  if ((state && state !== 'ready') || main?.done) return null;
  // 레이스 단추의 숫자가 없는 것과 못 읽은 것은 갈리지 않는다: 모르면 단정하지 않는다
  // 이번 레이스로 닿지 않아도 다음 턴의 목표 레이스로 닿으면 쓸 때가 없다
  const next = goalRacePt(i);
  if (main?.goal && main.left != null && (main.raceGain != null || main.left <= next))
    return (main.raceGain ?? 0) + next < main.left ? null : state === 'ready' ? 'sure' : 'if';
  return islandSpecial(i, null)?.choice.why === 'expiring' ? true : null;
}

/** 다음 특훈권(게이지의 절반이나 끝)까지 걸리는 훈련. 채웠거나 모르면 null */
const turnsToTicket = (plan: IslandPlan | null) =>
  plan && !plan.done ? (turnsTo('ticket', plan) ?? turnsTo('plan', plan)) : null;

/** 다음 턴이 레이스 날이면 그 앞 턴이 마지막이다 */
const lastTurnBefore = ({ turn }: AdviceInput, last: number) =>
  turn?.turn === last || (turn?.turn === last - 1 && turn.turnsLeft === 1);

/**
 * 특훈권을 쓰지 않고 건설 Pt도 올리지 않으며 기다릴 만함. 이번 훈련으로 다음 특훈권에 닿고(아니면 훈련해도 버려지지 않는다),
 * 우정이 적고, 다음 턴에 특훈할 수 있고, 한 턴 쉬어도 평가회 전에 계획을 채울 수 있을 때
 */
export function islandSave(i: AdviceInput): boolean {
  const { turn = 0, turnsLeft = null } = i.turn ?? {};
  // 우정을 보지 않고(null) 특훈권이 곧 나오는지만 본다
  const special = islandSpecial(i, null)?.choice;
  if (turn < SAVE_FROM_TURN || turnsLeft === 1 || special?.why !== 'expiring') return false;
  if (special.friends == null || special.friends >= SPECIAL_FRIENDS) return false;
  const plan = planOf(i);
  const toPlan = plan && turnsTo('plan', plan);
  return turnsToTicket(plan) === 1 && toPlan != null && toPlan < (plan?.evalTurns ?? 0);
}

/** 터커 외출에서 고를 것. 특훈권이 있거나 있는지 모르는데 책의 건설 Pt로 선을 넘을지 모르면 말하지 않는다 */
export function islandTucker(i: AdviceInput): 'book' | 'photo' | null {
  const plan = planOf(i);
  const { turn = 0 } = i.turn ?? {};
  if (!plan || plan.done || turn <= 0 || turn > ONE_TICKET_LAST_TURN) return null;
  const state = (i.menus ?? []).flatMap((r) => r.islandSpecial ?? []).at(-1)?.state;
  if (state === 'none') return 'book';
  if (state !== 'ready') return null;
  // 클래식 합숙이 시작되면 특훈권은 어차피 사라진다
  if (lastTurnBefore(i, LAST_TURN_BEFORE_CAMP)) return 'book';
  // 평가회 턴에는 남은 턴이 보이지 않는다. 책으로 계획을 채울 마지막 기회일 수 있어 사진집을 권하지 않는다
  if (plan.evalTurns == null) return null;
  // 평가회가 빠듯하면 계획을 채우는 것이 특훈권보다 먼저다. 책으로도 못 채우면 특훈권을 지킨다
  const deadline = islandDeadline(i);
  if (deadline) {
    const fills = plan.gains.some(
      (g) => g.goal === 'plan' && g.gain != null && g.left != null && g.gain + g.left <= BOOK_PT,
    );
    if (fills) return 'book';
    if (deadline.pace !== 'short') return null;
  }
  const tickets = plan.gains.filter((g) => g.goal === 'ticket');
  const to = (tickets.length ? tickets : plan.gains).filter(
    (g) => g.goal && g.gain != null && g.left != null,
  );
  // 이번 훈련으로 닿으면(left 0) 남은 양은 많아야 그 훈련의 상승량이다
  if (to.some((g) => g.gain! + g.left! <= BOOK_PT)) return 'photo';
  return tickets.length && to.some((g) => g.left! > 0) ? 'book' : null;
}

/**
 * 데뷔 전에 섬 특훈을 우정 쌓기보다 먼저 둘 때(사용자 결정 2026-12-31): 하면 우정 훈련을 켤 수 있게 되는 서포트가 있고, 데뷔 전에 우정 훈련을
 * 아직 하지 않았을 때. 하나라도 모르면 아니다
 */
const islandOpens = (i: AdviceInput): boolean =>
  (i.turn?.turn ?? DEBUT_TURN) < DEBUT_TURN &&
  i.usedFriendship === false &&
  opensFriendship(i.menus ?? []);

/** first = 앞에 둠, last = 추천할 다른 것이 없을 때만 추천이고 있으면 대안, spare = 다른 대안도 없을 때의 대안 */
export type SpecialRank = 'first' | 'last' | 'spare';
export interface RankedSpecial {
  choice: Extract<TurnChoice, { kind: 'special' }>;
  rank: SpecialRank;
}

/**
 * 데뷔 전에 우정을 쌓을 훈련을 곧 버려질 섬 특훈보다 먼저 둘 만한지(사용자 결정 2026-12-29). 그 훈련으로는 특훈권이 버려지지 않고 다음 턴에
 * 섬 특훈을 할 수 있을 때만이다: 둘 다 챙긴다. 이번 훈련으로 버려지면 섬 특훈이 먼저다. 섬 특훈에는 덱의 서포트가 모두 모이고 한 명당 훈련
 * 못지않게 올라(APK 159 실기기의 네 장: +9, +12, +14, 이벤트의 +5를 넣어 +18), 어느 훈련보다 적은 사람의 우정을 올리는 일이 없다(근거는
 * 지시서 T21 결정 기록).
 * 섬 특훈에 우정 훈련이 많이 모였으면 그것이 먼저다. 그 수를 아직 못 읽었으면 없는 것으로 본다: 데뷔 전에는 거의 늘 0명이라, 섬 특훈을 먼저
 * 보였다가는 곧 뒤집힌다(D387)
 */
export function islandWaits(i: AdviceInput, { choice }: RankedSpecial, stat: StatName): boolean {
  const { turn = 0, turnsLeft = null } = i.turn ?? {};
  // 데뷔전과 레이스 날에는 메뉴가 없다
  if (choice.why !== 'expiring' || turn >= DEBUT_TURN - 1 || turnsLeft === 1) return false;
  if ((choice.friends ?? 0) >= SPECIAL_FRIENDS || islandOpens(i)) return false;
  const read = (i.menus ?? []).findLast((r) => r.selected === stat && r.island)?.island;
  if (!read?.goal || !read.left) return false;
  // 파란 선을 넘는 훈련도 완성까지 남은 양이 보인다. 데뷔 전에는 계획이 하나뿐이라 특훈권이 있으면 그 선은 이미 지났다([실황] 특훈권이
  // 있는 180턴 가운데 179턴). 아직 앞이라고 읽었을 때만 넘는 것으로 본다
  return read.goal === 'ticket' || !beforeTicket(i);
}

/** 데뷔 전에 이번 훈련으로 특훈권이 버려짐: 섬 특훈이 우정도 올리고 특훈권도 지킨다 */
export const islandBuilds = (i: AdviceInput): boolean =>
  (i.turn?.turn ?? DEBUT_TURN) < DEBUT_TURN &&
  (i.menus ?? []).some((r) => !!islandWastes(i, r.selected));

/**
 * 다음 특훈권이 곧 나올 때 우정 수에 따라 어디에 둘지. 이 이유로 말하지 않으면 null
 * @param doomed 이번 턴에 무엇을 하든 버려짐
 */
function expiringRank(i: AdviceInput, friends: number | null, doomed: boolean): SpecialRank | null {
  const turn = i.turn?.turn ?? 0;
  // 근거가 본육성의 실황이라 인자작은 그대로 둔다
  if (i.factorRun || turn < DEBUT_TURN) return 'first';
  // 읽는 중이면 기다린다: 곧 0명으로 읽혀 추천이 뒤집힌다(D387). 끝내 못 읽으면 알린다
  if (friends == null) return i.specialReading ? null : 'last';
  const enough = doomed
    ? DOOMED_FRIENDS
    : turn <= JUNIOR_LAST_TURN
      ? EXPIRING_FRIENDS_JUNIOR
      : SPECIAL_FRIENDS;
  return friends >= enough ? 'first' : friends === enough - 1 ? 'last' : null;
}

/**
 * 섬 특훈을 쓸 때(근거는 `limits.ts`의 [무인도]). 바다의 집을 짓기 전에는 아끼지 않는다지만 지었는지 화면으로 알 수 없어 넣지 않는다
 * @param pressed 눌러 본 훈련에서 읽은 가장 많은 우정 서포트. 섬 특훈보다 많으면 그 훈련이 먼저다. 우정을 껐으면 null이고, 우정을
 *   이유로 권하지도 뒤로 두지도 않는다
 */
export function islandSpecial(i: AdviceInput, pressed: number | null): RankedSpecial | null {
  const { turn = 0 } = i.turn ?? {};
  if (turn <= 0) return null;
  if (!islandReady(i)) return null;
  // 단추는 어느 훈련을 눌러도 같다. 나중에 읽은 것이 맞고, 못 읽은 칸만 앞에서 채운다
  const seen = (i.menus ?? []).flatMap((r) => r.islandSpecial ?? []);
  const friends = seen.findLast((x) => x.friends != null)?.friends ?? null;
  const hint = seen.findLast((x) => x.hint != null)?.hint === true;
  const as = (why: RankedSpecial['choice']['why'], rank: SpecialRank): RankedSpecial => ({
    choice: { kind: 'special', friends, hint, why },
    rank,
  });
  const plan = planOf(i);
  const next = turnsToTicket(plan);
  // 평가회가 먼저 오면 이 계획에서는 다음 특훈권에 닿지 못한다
  const race = raceTakes(i);
  const soon =
    turn <= ONE_TICKET_LAST_TURN &&
    (!!race || (next != null && next <= Math.min(2, plan?.evalTurns ?? 2)));
  // 때가 있는 것이 우정 수보다 급한 이유다
  if (lastTurnBefore(i, LAST_TURN_BEFORE_CAMP)) return as('camp', 'first');
  // 근거가 본육성의 실황이라 인자작은 그대로 둔다
  if (!i.factorRun && lastTurnBefore(i, LAST_YEAR_TURN)) return as('final', 'first');
  // 근거의 턴에는 우정이 더 많은 훈련이 없었다. 있으면 다른 때와 같은 선을 쓴다
  const doomed = race === 'any' && (friends ?? 0) >= (pressed ?? 0);
  const rank = soon && (pressed == null ? 'first' : expiringRank(i, friends, doomed));
  const opens = pressed != null && islandOpens(i);
  if (rank) {
    const { choice } = as('expiring', rank);
    return {
      choice: { ...choice, ...(race ? { race } : {}), ...(opens ? { opens: true as const } : {}) },
      rank,
    };
  }
  if (opens && (friends ?? 0) < Math.max(SPECIAL_FRIENDS, pressed)) return as('opens', 'first');
  if (pressed == null || friends == null) return null;
  const leftover =
    !i.factorRun && turn >= LEFTOVER_FROM_TURN && friends === LEFTOVER_FRIENDS && friends > pressed;
  if (leftover) return as('leftover', 'last');
  if (friends < SPECIAL_FRIENDS) return null;
  return friends >= pressed ? as('friendship', 'first') : as('spare', 'spare');
}
