/**
 * 이번 턴의 추천 하나와 대안 하나(TRN-13 4단계). 할 수 있는 행동을 한 줄로 세워 앞에서 고른다. 점수로 합치지 않으므로
 * 어느 줄에서 정해졌는지가 그대로 이유가 된다. 순서의 뜻은 지시서 T21 4단계에 있다
 */
import { energyAfter } from './fixed.ts';
import { gimmickChoices } from './gimmick.ts';
import { pressMore } from './more.ts';
import { outingSpecialty } from './outing.ts';
import {
  CAMP_READY_ENERGY,
  FAIL_ENERGY,
  inCampMonths,
  JUNIOR_LAST_TURN,
  RECOVER_REST_TURN,
} from './limits.ts';
import {
  campReady,
  freeTurn,
  inCamp,
  infirmaryLit,
  isLowMood,
  lowEnergy,
  lowMood,
  raceOnly,
  refillEnergy,
} from './rules.ts';
import { raceEntry, raceForFans, raceForGoal, raceNow, ranEnough } from './race.ts';
import {
  scenarioBuilds,
  scenarioDeadline,
  scenarioOuting,
  scenarioRaceWastes,
  scenarioSave,
  scenarioSpecial,
  scenarioWaits,
  scenarioWastes,
  styleOf,
} from './scenario.ts';
import { DEBUT_TURN } from '../training/index.ts';
import { trainingFacts, type PressedTrainings } from './trainings.ts';
import {
  FACTOR_POINTS,
  STAT_KEYS,
  TRAINING_POINTS,
  type AdviceGroup,
  type AdviceInput,
  type RaceChoice,
  type ScenarioStyle,
  type TrainingFacts,
  type TrainingPoint,
  type TurnChoice,
} from './types.ts';

type Training = Extract<TurnChoice, { kind: 'training' }>;

/** 클수록 낫다. 모르면 null */
const POINT: Record<TrainingPoint, (f: TrainingFacts) => number | null> = {
  plan: (f) => (f.plan != null ? 1 : 0),
  fail: (f) => (f.failRate == null ? null : -f.failRate),
  friendship: (f) => (f.friendship ? (f.friends ?? 1) : 0),
  bond: (f) => f.bond,
  hint: (f) => (f.hint ? (f.hint.supportId ? 2 : 1) : 0),
  fill: (f) => f.fill,
  skillPt: (f) => f.skillPt,
};
/** 인자작은 힌트가 우정보다 앞서므로, 누가 주는지 아는 것만으로 앞세우지 않는다 */
const valueOf = (f: TrainingFacts, p: TrainingPoint, points: readonly TrainingPoint[]) =>
  p === 'hint' && points === FACTOR_POINTS ? Number(!!f.hint) : POINT[p](f);
/** 순서를 정할 때의 값. 실패율은 `SAFE_FAIL` 이하인지만 본다. 모르는 값은 가장 뒤 */
const rankOf = (f: TrainingFacts, p: TrainingPoint, points: readonly TrainingPoint[]) =>
  p === 'fail' ? Number(isSafe(f)) : (valueOf(f, p, points) ?? -1);
const isSafe = (f: TrainingFacts) => f.failRate != null && f.failRate <= f.safeFail;
/** 실패율이 상한을 넘음. 못 읽은 것은 넘는다고 하지 않는다 */
const overFail = (f: TrainingFacts) => (f.failRate ?? 0) > f.safeFail;
/** 추천으로도 대안으로도 권하지 않을 훈련(D386, D495). 평가회 전에 계획을 채울 마지막 기회만 위험해도 남긴다 */
const unfit = (f: TrainingFacts) => overFail(f) && f.plan == null;

/** 훈련끼리 견주는 순서 */
interface Order {
  points: readonly TrainingPoint[];
  /** 우정 쌓기가 먼저인 우정 훈련. always = 모두, one = 우정 1명인 것만(몇 명인지 모르면 1명으로 보지 않는다) */
  bond?: 'always' | 'one';
}
/** 우정 쌓기를 우정 훈련 바로 앞으로 옮긴다 */
const bondBefore = (points: readonly TrainingPoint[]) =>
  points
    .filter((p) => p !== 'bond')
    .flatMap((p): TrainingPoint[] => (p === 'friendship' ? ['bond', p] : [p]));
function orderOf(i: AdviceInput, off: ReadonlySet<AdviceGroup>): Order {
  const turn = i.turn?.turn ?? 0;
  const points = i.factorRun ? FACTOR_POINTS : TRAINING_POINTS;
  if (off.has('scenario') || !styleOf(i.scenarioId)?.bondFirst || turn <= 0) return { points };
  if (turn < DEBUT_TURN) return { points: bondBefore(points), bond: 'always' };
  return turn > DEBUT_TURN && turn <= JUNIOR_LAST_TURN && !i.factorRun
    ? { points: bondBefore(points), bond: 'one' }
    : { points };
}
const manyFriends = (f: TrainingFacts) =>
  f.friendship && (f.friends !== 1 || f.unknown.includes('friendship')) ? (f.friends ?? 1) : 0;

/** a가 먼저면 음수. 모두 같으면 실패율이 낮은 것, 그다음 `STAT_KEYS` 순이라 같은 값에서 늘 같다 */
const orderBy =
  ({ points, bond }: Order) =>
  (a: TrainingFacts, b: TrainingFacts) => {
    for (const p of points) {
      const more = bond === 'one' && p === 'bond' ? manyFriends(b) - manyFriends(a) : 0;
      if (more) return more;
      const d = rankOf(b, p, points) - rankOf(a, p, points);
      if (d) return d;
    }
    const fail = (a.failRate ?? 100) - (b.failRate ?? 100);
    return fail || STAT_KEYS.indexOf(a.stat) - STAT_KEYS.indexOf(b.stat);
  };

/** a가 b보다 못한 점이 하나도 없음. 덜 읽은 점이 있으면 그렇다고 하지 않는다 */
const covers = (a: TrainingFacts, b: TrainingFacts, points: readonly TrainingPoint[]) =>
  !a.unknown.length &&
  !b.unknown.length &&
  // 둘 다 읽었는데 값이 없는 것은 목표를 쓸 수 없는 때의 채우는 양뿐이다
  points.every((p) => (valueOf(a, p, points) ?? 0) >= (valueOf(b, p, points) ?? 0));

/** 스탯 상승의 합. 상한에 걸려 오르지 않는 양은 뺀다 */
const gainOf = ({ shown, overCap = 0 }: TrainingFacts) =>
  shown.gain == null ? null : shown.gain - overCap;

/** 화면의 표에서도, 상한까지만 세도 a가 b보다 못한 점이 하나도 없음. 못 읽은 칸이 있으면 그렇다고 하지 않는다 */
const looksBetter = (a: TrainingFacts, b: TrainingFacts) => {
  const cells = (f: TrainingFacts) => [
    f.shown.friends,
    f.shown.bond,
    f.shown.mark == null ? null : Number(f.shown.mark),
    f.shown.gain,
    gainOf(f),
    f.skillPt,
    f.failRate == null ? null : -f.failRate,
  ];
  const [x, y] = [cells(a), cells(b)];
  return x.every((v, k) => v != null && y[k] != null && v >= y[k]);
};

/** 눌러 본 훈련 가운데 모자란 스탯을 가장 많이 채우는지. 가장 많이 채우는 스탯도 앞서면 그 스탯. 채울 스탯이 없으면 스킬 Pt로 본다 */
function fillsMost(f: TrainingFacts, others: readonly TrainingFacts[]): Training['fillsMost'] {
  if (f.needPt != null && !f.fill) {
    const less = (x: TrainingFacts) => x.skillPt != null && x.skillPt < (f.skillPt ?? 0);
    return others.length > 0 && others.every(less) ? 'skillPt' : null;
  }
  const rivals = others.filter((x) => x.fill != null);
  if (!f.fill || !rivals.length || rivals.some((x) => x.fill! >= f.fill!)) return null;
  const [stat] = STAT_KEYS.filter((s) => f.fills[s]).sort((a, b) => f.fills[b]! - f.fills[a]!);
  return stat && rivals.every((x) => (x.fills[stat] ?? 0) < f.fills[stat]!) ? stat : 'all';
}

function asTraining(f: TrainingFacts, all: readonly TrainingFacts[], factor: boolean): Training {
  const others = all.filter((x) => x !== f);
  const points = factor ? FACTOR_POINTS : TRAINING_POINTS;
  return {
    kind: 'training',
    facts: f,
    seen: all.length,
    fillsMost: fillsMost(f, others),
    onlySafe: f.failRate === 0 && others.length > 0 && others.every((x) => !!x.failRate),
    best:
      others.length > 0 &&
      others.every((x) => covers(f, x, points) && !covers(x, f, points) && looksBetter(f, x)),
  };
}

/** 추천보다 한 점이라도 나은 훈련을 대안으로. 못한 점과 함께 말한다 */
function against(
  f: TrainingFacts,
  pick: TrainingFacts,
  all: readonly TrainingFacts[],
  { points }: Order,
  factor: boolean,
) {
  const diff = (p: TrainingPoint, a: TrainingFacts, b: TrainingFacts) => {
    // 누가 주는 힌트인지는 말로 견주지 않는다
    if (p === 'hint') return Number(!!a.hint) - Number(!!b.hint);
    const [x, y] = [POINT[p](a), POINT[p](b)];
    return x == null || y == null ? 0 : x - y;
  };
  const better = points.find((p) => diff(p, f, pick) > 0);
  // 실패율이 다르면 그것부터 알린다
  const worse = (['fail', ...points] as const).find((p) => diff(p, pick, f) > 0);
  if (!better || !worse) return null;
  // 인원의 차이는 화면의 표에 보이는 값으로, 두 쪽을 모두 읽었을 때만 말한다(D419). 쌓을 서포트는 2명부터 이유로 세지만 말할 때는
  // 실제 인원이다. 우정 훈련이 아닌 것을 알면 0명이다
  const gap = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
  const by =
    better === 'bond'
      ? gap(f.shown.bond, pick.shown.bond)
      : better === 'friendship'
        ? gap(f.shown.friends, pick.shown.friends)
        : diff(better, f, pick);
  return {
    ...asTraining(f, all, factor),
    versus: { better, by, worse },
  };
}

/** 말할 이유가 있는 훈련. 채우는 양은 둘 이상 눌러 봐야 견준다 */
const hasReason = (f: TrainingFacts, all: readonly TrainingFacts[]) =>
  f.plan != null ||
  f.friendship ||
  f.bond > 0 ||
  !!f.hint ||
  (!!f.fill && all.filter((x) => x.fill != null).length > 1);

/** 스킬 Pt만 이유인 훈련. 둘 이상 눌러 보고, 채우는 양을 못 읽은 훈련이 없어야 한다 */
const byPoints = (f: TrainingFacts, all: readonly TrainingFacts[]) =>
  !hasReason(f, all) &&
  f.needPt != null &&
  !!f.skillPt &&
  all.filter((x) => x.skillPt != null).length > 1 &&
  !all.some((x) => x.unknown.includes('fill'));

/** 체력이 낮아도 휴식보다 먼저 할 만함: 실패율이 0%이거나, `SAFE_FAIL` 이하이고 우정 훈련·핵심 힌트·건설 계획이 있음 */
const worthRisk = ({ facts: f }: Pick<Training, 'facts'>) =>
  f.failRate === 0 || (isSafe(f) && (f.friendship || !!f.hint || f.plan != null));

type Press = Extract<TurnChoice, { kind: 'press' }>;

/**
 * 인자작의 훈련 줄: 안 눌러 본 힌트는 힌트가 없는 훈련 앞에, 안 눌러 본 우정 훈련은 힌트도 우정도 없는 훈련 앞에 선다. 우정 쌓기가 먼저인
 * 때면(bondFirst) 우정을 쌓는 훈련의 뒤다
 */
function factorLine(
  pressed: readonly TurnChoice[],
  press: readonly Press[],
  bondFirst: boolean,
): TurnChoice[] {
  const hint = press.find((c) => c.why === 'hint');
  const friend = press.find((c) => c.why === 'friendship');
  const level = (c: TurnChoice) => {
    if (c.kind !== 'training') return 0;
    const { plan, hint, friendship, bond } = c.facts;
    if (plan != null) return 2;
    // 실패율이 높거나 모르는 훈련은 안 눌러 본 훈련보다 먼저 두지 않는다
    return !isSafe(c.facts) ? 0 : hint ? 2 : friendship || (bondFirst && bond) ? 1 : 0;
  };
  const split = (min: number) => {
    const at = pressed.findIndex((c) => level(c) < min);
    return at < 0 ? pressed.length : at;
  };
  const [a, b] = [split(2), split(1)];
  return [
    ...pressed.slice(0, a),
    ...(hint ? [hint] : []),
    ...pressed.slice(a, b),
    ...(friend ? [friend] : []),
    ...pressed.slice(b),
  ];
}

/** 우정이 1명뿐인 p보다 스탯이 (상한까지만 세어) 뚜렷이 더 오르고 다른 점도 못하지 않으면 더 오르는 양(시나리오 규칙). 하나라도 못 읽었으면 null */
function outgains(f: TrainingFacts, p: TrainingFacts, min: number): number | null {
  const by = (gainOf(f) ?? NaN) - (gainOf(p) ?? NaN);
  if (!(by >= min) || p.friends !== 1 || p.unknown.includes('friendship')) return null;
  if (f.skillPt == null || p.skillPt == null || f.skillPt < p.skillPt) return null;
  if (!isSafe(f) || p.failRate == null || p.plan != null || p.bond > f.bond) return null;
  if (p.hint && !f.hint) return null;
  return p.fill != null && (f.fill ?? -1) < p.fill ? null : by;
}

/** 가장 앞의 훈련이 우정 1명뿐일 때 그보다 먼저 둘 훈련. 데뷔 전에는 우정을 쌓는 순서가 따로 있다 */
function bigger(i: AdviceInput, facts: readonly TrainingFacts[], top: TrainingFacts | undefined) {
  const min = styleOf(i.scenarioId)?.biggerGain;
  if (!min || !top || i.factorRun || (i.turn?.turn ?? 0) <= DEBUT_TURN) return null;
  const [most] = facts
    .flatMap((f) => {
      const by = f === top ? null : outgains(f, top, min);
      return by == null ? [] : [{ f, by }];
    })
    .sort((a, b) => b.by - a.by || orderBy({ points: TRAINING_POINTS })(a.f, b.f));
  return most ? { f: most.f, over: { stat: top.stat, by: most.by } } : null;
}

/** 순서를 견줄 때 추천한 훈련의 자리: 우정 1명인 훈련보다 앞에 뒀으면 그 훈련의 자리다 */
const placeOf = ({ facts: f, over }: Training, facts: readonly TrainingFacts[]) =>
  facts.find((x) => x.stat === over?.stat) ?? f;

/** 훈련 줄에 설 것들(앞이 먼저): 눌러 본 훈련과, 단추로만 아는 안 눌러 본 훈련 */
function trainingLine(
  i: AdviceInput,
  { facts, friendly, hinted }: PressedTrainings,
  off: ReadonlySet<AdviceGroup>,
): TurnChoice[] {
  const factor = !!i.factorRun;
  const how = orderOf(i, off);
  const bondFirst = how.bond === 'always';
  const order = orderBy(how);
  const reasoned = facts.filter((f) => hasReason(f, facts));
  const points = facts.filter((f) => byPoints(f, facts) && (factor || isSafe(f)));
  // 본육성은 스킬 Pt만 이유인 훈련을 다른 이유가 있는 훈련보다 뒤에 두고, 실패율이 높거나 모르면 권하지 않는다. 인자작은 Pt가 스탯의 자리를 대신한다.
  // 실패율이 상한을 넘는 훈련은 이유가 있어도 맨 뒤다(D495)
  const pressed = factor
    ? [...reasoned, ...points].sort(order)
    : [
        ...reasoned.filter((f) => !unfit(f)).sort(order),
        ...points.sort(order),
        ...reasoned.filter(unfit).sort(order),
      ];
  const press: Press[] = [];
  if (friendly.length) press.push({ kind: 'press', why: 'friendship', stats: friendly, names: [] });
  if (hinted) press.push({ kind: 'press', why: 'hint', ...hinted });
  const [best] = pressed;
  const [open] = press;
  const big = off.has('scenario') ? null : bigger(i, facts, best);
  const line: TurnChoice[] = [
    ...(big ? [{ ...asTraining(big.f, facts, factor), over: big.over }] : []),
    ...pressed.filter((f) => f !== big?.f).map((f) => asTraining(f, facts, factor)),
  ];
  if (factor) return factorLine(line, press, bondFirst);
  if (!open) return line;
  // 안 눌러 본 우정 훈련은 우정이 아닌 훈련보다, 안 눌러 본 힌트는 채우는 양뿐인 훈련보다 먼저 볼 만하다
  const stronger =
    !!best &&
    (best.plan != null ||
      best.friendship ||
      (bondFirst && best.bond > 0) ||
      (open.why === 'hint' && (best.bond > 0 || !!best.hint)));
  return stronger ? [...line, open] : [open, ...line];
}

/** 눌러 본 훈련 모두 우정 서포트가 n명보다 적음. 더 많을 수 있거나 모르면 아니라고 본다 */
const fewFriends = (facts: readonly TrainingFacts[], n: number) =>
  facts.every((f) => !f.unknown.includes('friendship') && (!f.friendship || f.friends! < n));

/** 눌러 본 훈련 모두에서 이 점들을 끄지 않았고 다 읽었음. 아니면 '없다'고 하지 않는다 */
const allRead = (facts: readonly TrainingFacts[], points: readonly TrainingPoint[]) =>
  facts.length > 0 && facts.every((f) => !f.unknown.some((p) => points.includes(p)));

/** 체력이 낮아 레이스를 권하지 않음 */
const tiring = (i: AdviceInput) => i.turn?.energy != null && i.turn.energy <= FAIL_ENERGY;

/** 훈련이 약한 턴의 대안(시나리오 규칙). 여름 합숙 기간은 훈련이 강해 뺀다 */
function weakTurn(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  style: ScenarioStyle,
  { facts, friendly, allKnown, hinted }: PressedTrainings,
): TurnChoice | null {
  const t = freeTurn(i);
  if (!t || inCampMonths(t.turn) || off.has('bond')) return null;
  // 안 눌러 본 우정 훈련이나 핵심 힌트가 있거나 있는지 모르면 약한 턴이라고 하지 않는다
  if (!allKnown || friendly.length || hinted) return null;
  const weak =
    !off.has('hints') &&
    allRead(facts, ['friendship', 'bond', 'hint']) &&
    facts.every((f) => f.plan == null && !f.friendship && !f.bond && !f.hint);
  // 채울 스탯도 없고 Pt가 모자라면 그것이 레이스에 나갈 이유다(`limits.ts`의 [일정])
  const points = allRead(facts, ['fill', 'skillPt']) && facts.every((f) => !!f.needPt && !f.fill);
  // 레이스는 체력을 쓴다
  if (!weak || off.has('race') || tiring(i)) return null;
  return (
    (style.fans ? raceForFans(i) : null) ??
    (style.weakRace ? raceNow(i, points ? 'points' : 'weak', style.weakRace) : null)
  );
}

/**
 * 우정이 많아야 1명이고 스킬 Pt도 적은 턴의 레이스(시나리오 규칙). 눌러 본 훈련만 보고 말한다. 우정이나 Pt를 덜 읽었거나 안 눌러 본
 * 우정 훈련이 보이면 그렇다고 하지 않는다. 핵심 힌트는 보지 않는다(B16a). 쌓을 서포트는 몰라도 된다: 추천으로 올릴지는 `overtakes`가 정한다
 */
function lightTurn(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  { raceUnderPt, weakRace, fans }: ScenarioStyle,
  { facts, friendly }: PressedTrainings,
): RaceChoice | null {
  const t = freeTurn(i);
  if (!t || !raceUnderPt || i.factorRun || off.has('race') || off.has('bond')) return null;
  if (inCampMonths(t.turn) || tiring(i) || friendly.length) return null;
  const light =
    facts.length > 0 &&
    fewFriends(facts, 2) &&
    facts.every((f) => f.plan == null && f.skillPt != null && f.skillPt < raceUnderPt);
  return light ? ((fans ? raceForFans(i) : null) ?? raceNow(i, 'light', weakRace)) : null;
}

/**
 * `lightTurn`의 레이스를 훈련보다 먼저 추천할지(B16, B16a): 우정 훈련이 1명뿐이라 그것이 가장 나은 훈련이거나, 할 만한 훈련에
 * 우정도 쌓기도 없음. 핵심 힌트가 있어도 같다. 체력을 모르면 추천하지 않고, 할 만한 훈련에 쌓을 서포트(2명 이상)가 있으면 레이스는 대안이다
 */
const overtakes = (
  i: AdviceInput,
  { facts, bordersKnown }: PressedTrainings,
  /** 추천할 만한 가장 앞의 훈련 */
  top: TurnChoice | undefined,
) =>
  i.turn?.energy != null &&
  !facts.some((f) => !unfit(f) && f.bond > 0) &&
  ((top?.kind === 'training' && (top.facts.friendship || !!top.over)) ||
    (bordersKnown &&
      allRead(facts, ['friendship', 'bond']) &&
      facts.every((f) => unfit(f) || (!f.friendship && !f.bond))));

export interface TurnAdvice {
  pick: TurnChoice | null;
  alt: TurnChoice | null;
}

/** 훈련과 눌러 보기는 같은 종류의 행동이다 */
const family = (c: TurnChoice) => (c.kind === 'press' ? 'training' : c.kind);

/** 평가회까지 여유가 없는데 이번에 건설 계획을 채움 */
const completes = (c: TurnChoice) => c.kind === 'training' && c.facts.plan != null;

/** 할 수 있는 행동을 앞이 먼저인 한 줄로 세운다 */
function lineUp(i: AdviceInput, off: ReadonlySet<AdviceGroup>) {
  // 할 수 없는 행동(휴식, 레이스)은 시나리오 추천을 꺼도 `rules.ts`와 `race.ts`가 뺀다
  const style: ScenarioStyle = (!off.has('scenario') && styleOf(i.scenarioId)) || {};
  const deadline = off.has('scenario') ? null : scenarioDeadline(i);
  const pressed = trainingFacts(i, off, deadline);
  const { facts } = pressed;
  const care = !off.has('condition');
  const energy = care ? lowEnergy(i) : null;
  const camp = care ? campReady(i) : null;
  const refill = care ? refillEnergy(i) : null;
  const mood = care ? lowMood(i) : null;
  const race = off.has('race') ? null : raceForGoal(i);
  const factor = !!i.factorRun;
  const inOrder = trainingLine(i, pressed, off);
  // 체력이 낮으면 휴식보다 먼저 할 만한 훈련만 휴식 앞에 선다. 안 눌러 본 것은 그런 훈련이 있을 때만 함께 선다
  // 본육성에서 스킬 Pt만 이유면 쉬는 것이 먼저다
  const good = inOrder.filter(
    (c) => c.kind === 'training' && worthRisk(c) && (factor || !byPoints(c.facts, facts)),
  );
  const trainings =
    energy == null
      ? inOrder
      : [
          ...inOrder.filter((c) => c.kind === 'press' || good.includes(c)),
          ...inOrder.filter((c) => c.kind === 'training' && !good.includes(c)),
        ];
  // 레이스는 체력을 쓰므로 체력이 낮거나 모르면 훈련보다 먼저 두지 않는다. 합숙 기간은 훈련이 강해 뺀다
  const early =
    style.raceBelow != null &&
    !off.has('race') &&
    !off.has('bond') &&
    i.turn?.energy != null &&
    !tiring(i) &&
    !inCampMonths(i.turn.turn) &&
    fewFriends(facts, style.raceBelow)
      ? (race ?? raceNow(i, 'first', style.firstRace))
      : null;

  const enough = ranEnough(i);
  /** 이미 이어 나가서 추천하지 않는 레이스. 목표의 레이스는 아니다 */
  const tooMany = (c: RaceChoice) => enough && c.why !== 'goal';

  const fails = facts.flatMap((f) => f.failRate ?? []);
  const turn = i.turn?.turn ?? 0;
  const goOut = style.outingFrom != null && turn >= style.outingFrom && !inCamp(i) && !factor;
  const tired: TurnChoice[] =
    energy != null
      ? [
          ...(goOut ? [{ kind: 'outing', why: 'energy', energy } as const] : []),
          {
            kind: 'rest',
            why: 'energy',
            energy,
            // 못 읽은 훈련이 있으면 가장 낮은 실패율을 모른다
            minFail: fails.length && fails.length === facts.length ? Math.min(...fails) : null,
          },
        ]
      : [];
  // 약한 훈련보다 먼저인 레이스. 목표의 팬 수가 모자라면 그것이 더 급한 이유다
  const top = trainings.find((c) => !tooRisky(i, c));
  const light = lightTurn(i, off, style, pressed);
  const instead = light && overtakes(i, pressed, top) ? (race ?? light) : null;
  const weakRace = instead && !tooMany(instead) ? [instead] : [];
  // 이 턴 뒤의 평가회가 체력을 채워 주면 쉬기보다 레이스가 먼저다(`limits.ts`의 RECOVER_REST_TURN)
  const recover = off.has('scenario') ? 0 : energyAfter(i.scenarioId, turn);
  const bridge =
    energy != null && recover > 0 && !mood && !off.has('race') && turn !== RECOVER_REST_TURN
      ? raceNow(i, 'recover')
      : null;
  // 목표의 팬 수가 모자라면 그것이 더 급한 이유다
  const mend = bridge && (race ?? { ...bridge, recover });
  if (mend && !tooMany(mend)) tired.unshift(mend);
  // 이유가 없어 추천하지 않을 훈련은 셈하지 않는다
  const safe = good.length > 0;
  // 실패율이 높은 훈련은 섬 특훈과 견주지 않는다. 읽은 우정이 더 많을 때만 섬 특훈을 뒤로 둔다: 덜 읽은 것 때문에 좋은
  // 섬 특훈을 막지 않는다
  const fit = (f: TrainingFacts) => (energy == null ? !overFail(f) : worthRisk({ facts: f }));
  // 체력도 실패율도 모르는 훈련의 우정은 섬 특훈과 견주지 않는다(D416). 여기의 `energy`는 낮을 때만 값이 있어, 넉넉한 것을 알면
  // 전과 같다. `fit`은 마감 훈련에도 쓰여 그대로 둔다
  const blind = (f: TrainingFacts) => i.turn?.energy == null && f.failRate == null;
  const friends = facts.filter((f) => fit(f) && !blind(f)).map((f) => f.friends ?? 0);
  const ranked = off.has('scenario')
    ? null
    : scenarioSpecial(i, off.has('bond') ? null : Math.max(0, ...friends));
  const special = ranked?.choice ?? null;
  // 평가회 전에 계획을 채울 마지막 기회인 훈련은 섬 특훈보다 먼저다
  const last = trainings.filter((c) => c.kind === 'training' && completes(c) && fit(c.facts));
  // 인자작이면 힌트가 있는 훈련이 우정이 이유인 섬 특훈보다 먼저다
  const byHint =
    factor && special?.why === 'friendship' && !special.hint
      ? trainings.filter((c) => c.kind === 'training' && !!c.facts.hint && isSafe(c.facts))
      : [];
  // 데뷔 전에 특훈권을 버리지 않으면서 우정을 쌓는 훈련이 있으면 그것부터 하고, 섬 특훈은 다음 턴에 한다. 그런 훈련끼리의 순서는 그대로다
  const builds =
    ranked?.rank === 'first'
      ? trainings.filter(
          (c): c is Training =>
            c.kind === 'training' &&
            c.facts.bond > 0 &&
            (energy == null ? isSafe(c.facts) : worthRisk(c)) &&
            scenarioWaits(i, ranked, c.facts.stat),
        )
      : [];
  const use = special && ranked?.rank === 'first' ? [...byHint, ...builds, special] : [];
  const rest = safe ? [] : tired;
  // 섬 특훈은 실패하지 않고 체력을 쓰지 않아, 체력이 낮아도 휴식보다 먼저 할 수 있다. 의욕도 낮으면 외출이 그보다 먼저다
  const low = energy == null ? [] : mood ? (use.length ? [] : rest) : [...last, ...use, ...rest];
  // 본육성에서 스킬 Pt만 이유인 훈련은 목표의 레이스보다도 뒤다
  const weakest = (c: TurnChoice) => c.kind === 'training' && !factor && byPoints(c.facts, facts);
  const line: TurnChoice[] = [
    ...(race?.last ? [race] : []),
    ...(camp != null ? [{ kind: 'rest', why: 'camp', energy: camp } as const] : []),
    ...(refill != null ? [{ kind: 'outing', why: 'refill', energy: refill } as const] : []),
    ...low,
    ...(mood
      ? [
          mood.camp
            ? ({ kind: 'rest', why: 'mood', mood: mood.mood } as const)
            : ({ kind: 'outing', why: 'low', mood: mood.mood } as const),
        ]
      : []),
    ...(early && !tooMany(early) ? [early] : []),
    ...last,
    ...use,
    ...rest,
    ...(top ? weakRace : []),
    ...trainings.filter((c) => !weakest(c)),
    // 먼저 할 만한 훈련이 있어도 체력이 낮은 것은 쉴 이유다
    ...tired,
    ...(race ? [race] : []),
    ...trainings.filter(weakest),
    ...(special && ranked?.rank === 'last' ? [special] : []),
    // 할 만한 훈련이 없으면 아껴 둔 섬 특훈이 먼저다
    ...weakRace,
  ];
  // 먼저 두지 않은 레이스는 대안이 된다
  const late = [early, mend].find((c) => c && tooMany(c)) ?? null;
  return {
    line,
    trainings,
    facts,
    pressed,
    style,
    deadline,
    special,
    rank: ranked?.rank,
    builds,
    energy,
    enough,
    late,
  };
}

type LineUp = ReturnType<typeof lineUp>;

/** 대안으로도 내지 않을 훈련. 대안도 권하는 것이다(D386) */
const tooRiskyAlt = (c: TurnChoice): boolean => c.kind === 'training' && unfit(c.facts);

/** 추천하지 않을 훈련(D367, D495). 체력을 모르면 계획을 채울 마지막 기회도 위험하면 대안까지만이다 */
const tooRisky = (i: AdviceInput, c: TurnChoice): boolean =>
  c.kind === 'training' && (i.turn?.energy == null ? overFail : unfit)(c.facts);

/** 지금 쓰지 않으면 특훈권을 잃음 */
const losing = (c: TurnChoice | null) =>
  c?.kind === 'special' && (c.why === 'camp' || c.why === 'expiring' || c.why === 'final');

/** 곧 버려질 섬 특훈보다 앞에 둔, 우정을 쌓는 훈련(데뷔 전) */
const isBuild = ({ builds }: Pick<LineUp, 'builds'>, c: TurnChoice | null) =>
  c?.kind === 'training' && builds.some((b) => same(b, c));

/** 기믹을 보기 전의 추천과 대안 */
function firstTwo(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  { line, trainings, facts, pressed, style, deadline, special, rank, energy }: LineUp,
): TurnAdvice {
  const first = line.find((c) => !tooRisky(i, c)) ?? null;
  // 실패율이 높다는 것은 체력이 낮다는 뜻이다: 체력이 넉넉한 것을 모르면, 위험한 훈련을 건너뛰어 앞에 온 레이스는 추천하지 않는다
  const skipped = !!line[0] && tooRisky(i, line[0]) && (i.turn?.energy == null || tiring(i));
  const pick = skipped && first?.kind === 'race' ? null : first;
  // 평가회 전에 계획을 채울 마지막 기회는 위험해도 대안에 남긴다
  const fills = line.find((c) => tooRisky(i, c) && completes(c));
  if (fills) return { pick, alt: fills };
  if (!pick) return { pick: null, alt: null };

  // 안 눌러 본 우정 훈련은 추천이나 대안 가운데 하나에 꼭 들어간다
  const friendly = openPress(i, trainings, pick);
  // 특훈권을 곧 잃는 것은 그보다 먼저 알린다
  const urgent = line.find(
    (c) => family(c) !== family(pick) && (c.kind === 'special' || completes(c)),
  );
  const lose = special && losing(special) && urgent && pick.kind !== 'special';
  if (lose && rank === 'first') return { pick, alt: urgent };
  if (friendly && friendly !== pick) return { pick, alt: friendly };
  if (lose) return { pick, alt: urgent };
  // 체력이 낮으면 휴식이 대안이고, 휴식도 건설 Pt를 올리지 않는다
  const rests = !off.has('condition') && !off.has('bond');
  const save: TurnChoice | null =
    energy == null && rests && !off.has('scenario') && scenarioSave(i)
      ? { kind: 'outing', why: 'save' }
      : null;
  // 훈련 대신 고른 레이스도 특훈권을 버릴 수 있으면 기다리기를 함께 알린다. 목표의 레이스가 이번뿐이면 기다릴 수 없다
  const risksTicket =
    pick.kind === 'race' && pick.why !== 'entry' && !pick.last && !!scenarioRaceWastes(i);
  if (save && (pick.kind === 'special' || risksTicket)) return { pick, alt: save };
  const resting = (c: TurnChoice) =>
    c.kind === 'rest' || (c.kind === 'outing' && c.why === 'energy');
  // 쉬라고 할 때는 평가회 전에 계획을 채울 마지막 기회인 훈련도 알린다
  const fill = resting(pick) ? trainings.find(completes) : null;
  if (fill) return { pick, alt: fill };
  const noRest = !!deadline && !!style.restBuildsNothing && !resting(pick);
  const others = line.filter((c) => family(c) !== family(pick) && !tooRiskyAlt(c));
  // 휴식을 빼면서 체력을 쓰는 레이스나 위험한 훈련을 대신 내지 않는다
  const risky = (c: TurnChoice) =>
    energy != null && (c.kind === 'race' || (c.kind === 'training' && !worthRisk(c)));
  const other = others.find((c) => !(noRest && (resting(c) || risky(c))));
  // 쉬라고 할 때 위험한 훈련보다는 아껴 둔 섬 특훈이 낫다
  if (special && pick.kind === 'rest' && (!other || risky(other))) return { pick, alt: special };
  if (other) return { pick, alt: other };
  const how = orderOf(i, off);
  const versusPick = (f: TrainingFacts) => {
    if (pick.kind !== 'training') return null;
    const alt = against(f, pick.facts, facts, how, !!i.factorRun);
    return alt && !tooRiskyAlt(alt) && !(noRest && risky(alt)) ? alt : null;
  };
  const rest =
    pick.kind === 'training' ? facts.filter((f) => f !== pick.facts).sort(orderBy(how)) : [];
  // 우정 쌓기에 밀린 우정 훈련은 대안에 보인다
  if (how.bond && pick.kind === 'training' && pick.facts.bond > 0 && !pick.facts.friendship) {
    const pushed = rest
      .filter((f) => f.friendship)
      .map(versusPick)
      .find((c) => c);
    if (pushed) return { pick, alt: pushed };
  }
  // 추천하지 못한 레이스보다는 안 눌러 본 핵심 힌트를 먼저 알린다(아래)
  const weak =
    pick.kind === 'training' && !completes(pick) && !pressed.hinted
      ? (weakTurn(i, off, style, pressed) ?? lightTurn(i, off, style, pressed))
      : null;
  // 우정이 적어 섬 특훈을 권하지 않았는데 훈련이나 레이스를 하면 특훈권이 버려진다
  if (pick.kind === 'training' && !completes(pick) && save) return { pick, alt: save };
  if (weak) return { pick, alt: weak };
  if (pick.kind === 'press')
    return { pick, alt: trainings.find((c) => c.kind === 'training' && !tooRiskyAlt(c)) ?? null };
  if (pick.kind !== 'training') return { pick, alt: others.find((c) => c.kind === 'rest') ?? null };
  // 추천에 힌트가 없는데 안 눌러 본 훈련에 `!`가 떴고 핵심 힌트가 남았으면 그것부터
  const hinted = trainings.find((c) => c.kind === 'press');
  if (hinted && !pick.facts.hint) return { pick, alt: hinted };
  const next = rest.map(versusPick).find((c) => c);
  if (next) return { pick, alt: next };
  // 특훈권은 아껴도 되지만 쓸 만하면 알린다
  return { pick, alt: hinted ?? special };
}

/**
 * 추천이나 대안에 꼭 남길 안 눌러 본 훈련: 우정 훈련. 인자작이면 힌트가 먼저이고, 추천에 이미 힌트가 있으면 우정 훈련이다
 */
function openPress(
  i: AdviceInput,
  trainings: readonly TurnChoice[],
  pick: TurnChoice | null,
): TurnChoice | undefined {
  const by = (why: 'friendship' | 'hint') =>
    trainings.find((c) => c.kind === 'press' && c.why === why);
  const hint = i.factorRun ? by('hint') : undefined;
  const said = !!hint && !!pick && same(pick, hint);
  if (hint && !said && !(pick?.kind === 'training' && pick.facts.hint)) return hint;
  const friend = by('friendship');
  // 추천이 이미 말한 훈련을 두 번 말하지 않는다
  return said && friend ? (without(friend, hint) ?? undefined) : friend;
}

/**
 * 눌러 봤는데 실패율을 못 읽은 훈련 가운데, 읽으면 추천을 바꿀 수 있는 것. 못 읽은 것은 줄의 뒤로 밀리므로 그대로 단정하지 않는다.
 * 레이스, 섬 특훈, 의욕, 안 눌러 본 훈련이 먼저인 턴에는 묻지 않는다
 */
function reread(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  facts: readonly TrainingFacts[],
  pick: TurnChoice | null,
  /** 위험해서 추천하지 않은 훈련이 있음: 못 읽은 것이 더 나을 수 있다 */
  risky = false,
): Press | null {
  const resting = pick?.kind === 'rest' || pick?.kind === 'outing';
  if (pick && pick.kind !== 'training' && !(resting && pick.why === 'energy')) return null;
  // 기믹이 권한 훈련은 순서로 고른 것이 아니라 그 훈련의 실패율만 묻는다
  if (pick?.gimmick)
    return pick.kind === 'training' && pick.facts.failRate == null
      ? { kind: 'press', why: 'reread', stats: [pick.facts.stat], names: [] }
      : null;
  const order = orderBy(orderOf(i, off));
  // 본육성에서 스킬 Pt만 이유인 훈련은 다른 이유가 있는 훈련과 휴식의 뒤다
  const points =
    !!i.factorRun || !pick || (pick.kind === 'training' && byPoints(pick.facts, facts));
  const stats = facts
    .filter((f) => f.failRate == null)
    .filter(
      (f) =>
        hasReason(f, facts) ||
        (points && byPoints(f, facts)) ||
        ((!!pick || risky) && f.unknown.includes('fill')),
    )
    // 실패하지 않고 많이 채운다고 쳐도 추천보다 뒤면 물을 것이 없다
    .filter(
      (f) =>
        pick?.kind !== 'training' ||
        order(
          { ...f, failRate: 0, fill: f.unknown.includes('fill') ? Infinity : f.fill },
          placeOf(pick, facts),
        ) < 0,
    )
    .map((f) => f.stat);
  return stats.length ? { kind: 'press', why: 'reread', stats, names: [] } : null;
}

/** 꼭 남길 대안: 안 눌러 본 우정 훈련, 곧 잃을 특훈권, 계획을 채울 마지막 기회 */
function mustShow(
  i: AdviceInput,
  { trainings, rank }: Pick<LineUp, 'trainings' | 'rank'>,
  { pick, alt }: TurnAdvice,
): boolean {
  const lit = openPress(i, trainings, pick);
  return (
    !!alt && ((!!lit && same(lit, alt)) || (losing(alt) && rank === 'first') || completes(alt))
  );
}

/** 뒤로 미룬 레이스가 밀어내지 않을 대안. 특훈권을 곧 잃는 것은 순위와 관계없이 남긴다 */
const keepsFrom = (i: AdviceInput, lined: LineUp, base: TurnAdvice) =>
  losing(base.alt) || mustShow(i, lined, base);

/** 이어 나가서 추천하지 않은 레이스를 대안으로 둔다. 추천할 다른 것이 없으면 대안만 내지 않는다 */
function withLate(i: AdviceInput, lined: LineUp, base: TurnAdvice): TurnAdvice {
  const { pick } = base;
  if (!lined.late || !pick || pick.kind === 'race' || keepsFrom(i, lined, base)) return base;
  return { pick, alt: lined.late };
}

/**
 * [양호실]이 켜져 있으면 대안으로 둔다(T31). 공략은 빨리 고치라고 하지만([컨디션]) 휴식·우정 훈련·섬 특훈과의 앞뒤는 말하지 않는다.
 * 이번에 놓치면 안 되는 대안과 이번 턴의 공략은 그대로 둔다: 양호실은 다음 턴에도 켜져 있다. 눌러 보기가 추천이면 대안이 실제로
 * 할 행동이다
 */
function withInfirmary(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  lined: LineUp,
  base: TurnAdvice,
): TurnAdvice {
  const { pick, alt } = base;
  if (off.has('condition') || !infirmaryLit(i)) return base;
  if (alt && (!pick || pick.kind === 'press' || alt.gimmick || keepsFrom(i, lined, base)))
    return base;
  return { pick, alt: { kind: 'infirmary', why: 'lit' } };
}

/** 다섯 훈련을 모두 읽었는데도 추천할 것이 없으면 양호실이 추천이다 */
function infirmaryFirst({ facts }: LineUp, advice: TurnAdvice): TurnAdvice {
  const all = facts.length === STAT_KEYS.length && facts.every((f) => !f.unknown.length);
  return !advice.pick && advice.alt?.kind === 'infirmary' && all
    ? { pick: advice.alt, alt: null }
    : advice;
}

/** 읽으면 바뀔 수 있는 훈련이 있으면 추천은 다시 눌러 보기, 대안은 읽은 것에서 고른 추천이다 */
function withReread(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  lined: LineUp,
  base: TurnAdvice,
): TurnAdvice {
  const { facts, trainings, rank, line, special } = lined;
  const { pick, alt } = base;
  const risky = pick ? undefined : line.find((c) => tooRisky(i, c));
  // 섬 특훈을 미루고 고른 훈련이면, 실패율을 읽었을 때 그 자리에 설 수 있는 훈련만 묻는다
  const rivals =
    special && rank && isBuild(lined, pick)
      ? facts.filter((f) => f.bond > 0 && scenarioWaits(i, { choice: special, rank }, f.stat))
      : facts;
  const again = reread(i, off, rivals, pick, !!risky);
  if (!again) return base;
  const asked = (c: TurnChoice | null) =>
    c?.kind === 'training' && again.stats.includes(c.facts.stat);
  const kept = mustShow(i, { trainings, rank }, base);
  const next = kept || asked(pick) ? alt : (pick ?? risky ?? null);
  return {
    pick: { ...again, ...(asked(pick) && pick?.gimmick ? { gimmick: pick.gimmick } : {}) },
    alt: [next, alt].find((c) => c && !asked(c) && !tooRiskyAlt(c)) ?? null,
  };
}

/**
 * 훈련하면 특훈권이 버려질 때 그 사실을 늘 알린다(D370). 우정이 적어 섬 특훈을 권하지 않았어도 대안으로 둔다. 실황에서 섬 특훈만큼 고른
 * 레이스와 외출로 기다리기, 꼭 남길 대안이 이미 있으면 그것을 두고 훈련의 이유에 적는다
 */
function withTicket(
  i: AdviceInput,
  off: ReadonlySet<AdviceGroup>,
  lined: LineUp,
  { pick, alt }: TurnAdvice,
): TurnAdvice {
  const wastes = (c: TurnChoice | null) =>
    c?.kind === 'training' ? scenarioWastes(i, c.facts.stat) : null;
  if (off.has('scenario') || pick?.kind === 'special' || alt?.kind === 'special')
    return { pick, alt };
  const special = scenarioSpecial(i, null)?.choice;
  const keep =
    alt?.kind === 'race' ||
    (alt?.kind === 'outing' && alt.why === 'save') ||
    alt?.kind === 'infirmary' ||
    !!alt?.gimmick ||
    mustShow(i, lined, { pick, alt });
  if (special && wastes(pick) && !keep) return { pick, alt: special };
  const mark = (c: TurnChoice | null) => {
    const ticket = wastes(c);
    return c && ticket ? { ...c, ticket } : c;
  };
  return { pick: mark(pick), alt: mark(alt) };
}

export function chooseTurn(i: AdviceInput, off: ReadonlySet<AdviceGroup>): TurnAdvice {
  // 레이스만 할 수 있는 날에는 고를 것이 없다
  if (raceOnly(i)) return { pick: null, alt: null };
  const lined = lineUp(i, off);
  const first = withInfirmary(i, off, lined, withEntry(i, off, lined));
  const { pick, alt } = infirmaryFirst(
    lined,
    withTicket(i, off, lined, withReread(i, off, lined, first)),
  );
  const book = off.has('scenario') ? null : scenarioOuting(i);
  const ticket = off.has('scenario') ? null : scenarioRaceWastes(i);
  const tell = (c: TurnChoice | null) => {
    if (ticket && c?.kind === 'race') return { ...c, ticket };
    if (alt?.kind === 'special' && c === pick && isBuild(lined, pick))
      return { ...pick!, later: true as const };
    if (c?.kind === 'special' && c.why === 'expiring' && !off.has('bond') && scenarioBuilds(i))
      return { ...c, builds: true as const };
    // 건설 Pt를 아끼려는 외출이면 늘 사진집이다
    const tucker = c?.kind === 'outing' && c.why === 'save' ? 'photo' : book;
    if (c?.kind !== 'outing') return c;
    const specialty = c.why === 'refill' ? null : outingSpecialty(i);
    return { ...c, ...(tucker ? { tucker } : {}), ...(specialty ? { specialty } : {}) };
  };
  // 눌러 보라는 말은 한 턴에 하나까지다
  const order = orderBy(orderOf(i, off));
  // 대안 자리를 섬 특훈이 써서 빠진, 안 눌러 본 우정 훈련이나 힌트도 여기서 알린다
  const lit = isBuild(lined, pick) ? openPress(i, lined.trainings, pick) : undefined;
  const more =
    pick?.kind === 'press' || alt?.kind === 'press'
      ? null
      : lit?.kind === 'press'
        ? lit.stats[0]
        : pressMore(
            i,
            off,
            pick,
            (a, b) => order(a, pick?.kind === 'training' ? placeOf(pick, lined.facts) : b) < 0,
            lined.deadline,
          );
  const told = tell(pick);
  return { pick: told && more ? { ...told, more } : told, alt: tell(alt) };
}

/** 출주표에 있는 턴이면 그 레이스가 언제나 추천이고, 없었다면 추천했을 행동이 대안이다 */
function withEntry(i: AdviceInput, off: ReadonlySet<AdviceGroup>, lined: LineUp): TurnAdvice {
  const base = withGimmick(i, off, lined);
  const entry = off.has('race') ? null : raceEntry(i);
  if (!entry) return base;
  // 레이스를 추천했을 턴이면 다른 행동을 대안으로 낸다
  const { pick, alt } = base;
  const next = [pick, alt].find((c) => c && c.kind !== 'race' && !tooRiskyAlt(c));
  return { pick: entry, alt: next ?? null };
}

function withGimmick(i: AdviceInput, off: ReadonlySet<AdviceGroup>, lined: LineUp): TurnAdvice {
  const base = withLate(i, lined, firstTwo(i, off, lined));
  if (off.has('scenario')) return base;
  const { pick, alt } = base;
  const ahead = lined.trainings.find((c) => c.kind === 'training' && c.over);
  const best =
    ahead?.kind === 'training' ? ahead.facts : [...lined.facts].sort(orderBy(orderOf(i, off)))[0];
  const asked = gimmickChoices(i, off, { ...lined, best }, (f) =>
    asTraining(f, lined.facts, !!i.factorRun),
  ).filter((c) => !tooRiskyAlt(c) || (!!pick && same(c, pick)));
  // 이미 이어 나갔으면 기믹이 권하는 레이스도 대안으로만 둔다: 기믹의 다른 행동이 먼저다
  const isLate = (c: TurnChoice) => lined.enough && c.kind === 'race' && c.why !== 'goal';
  const [ask, second] = [...asked.filter((c) => !isLate(c)), ...asked.filter(isLate)];
  if (!ask) return base;
  // 안 눌러 본 우정 훈련은 기믹이 있어도 추천이나 대안에 남는다
  const lit = openPress(i, lined.trainings, pick);
  // 기다리는 외출은 이유와 함께 두고 기믹도 권한다고 알린다
  if (ask.kind === 'outing' && alt?.kind === 'outing' && alt.why === 'save')
    return { pick, alt: { ...alt, gimmick: ask.gimmick } };
  // 특훈권을 곧 잃는다는 것도 남는다
  const lost = (c: TurnChoice | null) => losing(c) && lined.rank === 'first';
  // 평가회 전에 계획을 채울 마지막 훈련도 남는다(D418). 기믹이 바로 그 훈련을 권하면 기믹도 권한다고 알린다
  const fills = !!alt && completes(alt) && !same(ask, alt);
  const late = isLate(ask);
  const kept =
    lost(alt) || fills || (!!lit && !!alt && same(lit, alt)) || (late && keepsFrom(i, lined, base));
  if (pick && same(ask, pick)) {
    // 이미 추천이면 이유는 그대로 두고 기믹도 권한다고 알린다
    const next = second && !same(second, pick) && !kept ? second : alt;
    return { pick: { ...pick, gimmick: ask.gimmick }, alt: next };
  }
  // 추천이 이미 눌러 보라고 한 훈련이면 나누어 다시 말하지 않는다. 다른 훈련도 함께 말하고 있어 기믹 표시는 붙이지 않는다(D418)
  if (ask.kind === 'press' && pick?.kind === 'press' && !without(ask, pick)) return { pick, alt };
  // 때를 놓치면 안 되는 것과 체력은 기믹보다 앞선다. 추천할 것이 없는데 급하지 않은 기믹만 있으면 대안만 내지 않는다
  const must =
    !!pick &&
    ((pick.kind === 'race' && pick.why !== 'entry' && pick.last) ||
      completes(pick) ||
      lost(pick) ||
      // 섬 특훈을 미루고 앞에 둔 훈련도 섬 특훈처럼 기믹보다 먼저다
      (lost(alt) && isBuild(lined, pick)));
  if (must || late || !fitsNow(i, off, ask)) return pick ? { pick, alt: kept ? alt : ask } : base;
  const open = openPress(i, lined.trainings, ask);
  const next = [lost(alt) || fills ? alt : null, without(open, ask), second, pick, alt].find(
    (c) => c && !same(c, ask) && !tooRiskyAlt(c),
  );
  return { pick: ask, alt: next ?? null };
}

/** 쉬는 행동 */
const RESTS: ReadonlySet<TurnChoice['kind']> = new Set(['rest', 'outing']);

/** 눌러 보기에서 추천이 이미 말한 훈련을 뺀 것. 남는 것이 없으면 null */
function without(c: TurnChoice | undefined, pick: TurnChoice): TurnChoice | null {
  if (c?.kind !== 'press') return null;
  const stats = pick.kind === 'press' ? c.stats.filter((s) => !pick.stats.includes(s)) : c.stats;
  return stats.length ? { ...c, stats } : null;
}

/** 같은 행동인지. 훈련은 스탯까지 같아야 한다 */
function same(a: TurnChoice, b: TurnChoice): boolean {
  if (a.kind === 'training' && b.kind === 'training') return a.facts.stat === b.facts.stat;
  if (a.kind === 'press' && b.kind === 'press') return `${a.stats}` === `${b.stats}`;
  return a.kind === b.kind;
}

/**
 * 지금 체력과 의욕에서 추천 자리에 둘 만한 행동인지. 아니면 대안으로만 알린다. 체력을 모르면 체력을 이유로 하거나 체력을 쓰는
 * 행동을 앞에 두지 않는다. 휴식이 없는 시나리오에서도 같다
 */
function fitsNow(i: AdviceInput, off: ReadonlySet<AdviceGroup>, c: TurnChoice): boolean {
  const { energy = null, mood = null } = i.turn ?? {};
  if (c.kind === 'outing' && isLowMood(mood)) return true;
  if (RESTS.has(c.kind)) return energy != null && energy <= CAMP_READY_ENERGY;
  if (c.kind === 'training' && overFail(c.facts)) return false;
  if (energy == null) return c.kind !== 'race';
  if (off.has('condition') || !tiring(i)) return true;
  return c.kind === 'special' || (c.kind === 'training' && worthRisk(c));
}
