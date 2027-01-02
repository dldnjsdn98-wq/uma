/**
 * 눌러 본 훈련에서 아는 것(추천의 근거)과 비교 표의 표시(TRN-13 3단계). 화면에서 읽은 칸이 없으면 아무것도 내지 않는다.
 * 무엇이 나은지는 `turn-choice.ts`가 정한다
 */
import type { StatName } from '../training/index.ts';
import { bondCount, friendshipCount, friendshipMore, friendshipOf } from './bond.ts';
import { isRead, type TrainingComparison, type TrainingMarks } from './compare.ts';
import { overCap, statRoom } from './caps.ts';
import { comingPt } from './fixed.ts';
import { deckKeyHints, hintedTrainings, hintReason, hintUnread } from './hint.ts';
import { BOND_MIN, LAST_CAMP_TURNS, SAFE_FAIL } from './limits.ts';
import { pointGap, shortfalls, usesTargets } from './rules.ts';
import { styleOf } from './scenario.ts';
import {
  STAT_KEYS,
  type AdviceGroup,
  type AdviceInput,
  type TrainingFacts,
  type TrainingMenuRead,
  type TrainingPoint,
} from './types.ts';

type Off = ReadonlySet<AdviceGroup>;

/** 같은 훈련을 다시 눌렀으면 나중 값 */
const latest = (i: AdviceInput): TrainingMenuRead[] => [
  ...new Map((i.menus ?? []).map((r) => [r.selected, r])).values(),
];

/** 이번 턴에 읽은 것에서 아는 훈련들 */
function known(i: AdviceInput, off: Off) {
  const menus = latest(i);
  return {
    menus,
    friendly: off.has('bond') ? [] : STAT_KEYS.filter((s) => friendshipOf(menus, s)),
    hinted: off.has('hints') ? [] : hintedTrainings(menus),
  };
}

export interface PressedTrainings {
  facts: TrainingFacts[];
  /** 아직 안 눌러 본 우정 훈련 */
  friendly: StatName[];
  /** 다섯 훈련이 우정 훈련인지 모두 앎 */
  bordersKnown: boolean;
  /** 거기에 더해, 핵심 힌트가 남았으면 `!`가 떴는지도 모두 앎 */
  allKnown: boolean;
  /** 아직 안 눌러 본, `!`가 뜬 훈련. 덱에 핵심 힌트가 안 남았으면 null */
  hinted: { stats: StatName[]; names: string[] } | null;
}

/**
 * 눌러 본 훈련마다 아는 것(`STAT_KEYS` 순)과, 단추로 아는 안 눌러 본 훈련. 턴을 모르면 지난 턴의 값일 수 있어 내지 않는다
 * @param deadline 평가회까지 여유가 없을 때 이번에 계획을 채우는 훈련(`islandDeadline`)
 */
export function trainingFacts(
  i: AdviceInput,
  off: Off,
  deadline: { evalTurns: number; fills: readonly StatName[] } | null,
): PressedTrainings {
  if (!i.turn)
    return { facts: [], friendly: [], bordersKnown: false, allKnown: false, hinted: null };
  const k = known(i, off);
  const short = off.has('stats') ? null : shortfalls(i);
  const names = deckKeyHints(i);
  const coming = comingPt(i.scenarioId, i.turn.turn);
  const gap = off.has('skills') ? null : pointGap({ ...i, skillPt: i.turn.skillPt, coming });
  // 스탯이 Pt보다 먼저다: 목표 스탯을 쓰는데 지금 스탯을 못 읽었으면 Pt만 보고 고르지 않는다
  const unread = !off.has('stats') && !short && usesTargets(i);
  const needPt = i.factorRun ? (gap ?? 0) : unread ? null : gap || null;
  const lastCampFail = (!off.has('scenario') && styleOf(i.scenarioId)?.lastCampFail) || SAFE_FAIL;
  const room = statRoom(i.turn);
  const facts = STAT_KEYS.flatMap((stat): TrainingFacts[] => {
    const read = k.menus.find((r) => r.selected === stat);
    if (!read) return [];
    const friendship = k.friendly.includes(stat);
    const b = off.has('bond') ? null : bondCount(read, i.turn!.turn);
    const readable = isRead(read.gains) && read.failRate != null;
    const fills: TrainingFacts['fills'] = {};
    if (readable)
      for (const g of short ?? [])
        fills[g.stat] = Math.min(g.gap, read.gains[STAT_KEYS.indexOf(g.stat)]!);
    const friends = friendship ? friendshipCount(read) || null : null;
    const lit = friendshipOf(k.menus, stat);
    const shown: TrainingFacts['shown'] = {
      friends: off.has('bond')
        ? 0
        : friendship
          ? friendshipMore(read)
            ? null
            : friends
          : lit === false
            ? 0
            : null,
      bond: off.has('bond') ? 0 : b && !b.more ? b.bond : null,
      mark: off.has('hints')
        ? false
        : k.hinted.includes(stat) || (hintUnread(k.menus, stat) ? null : false),
      gain: isRead(read.gains) ? read.gains.reduce((sum, g) => sum + g, 0) : null,
    };
    const over = overCap(read.gains, room).reduce((sum, x) => sum + x, 0);
    const unknown: TrainingPoint[] = [];
    const miss = (p: TrainingPoint, yes: boolean) => yes && unknown.push(p);
    miss('fail', read.failRate == null);
    miss(
      'friendship',
      !off.has('bond') &&
        (friendship
          ? friends == null || friendshipMore(read)
          : friendshipOf(k.menus, stat) == null),
    );
    miss('bond', !off.has('bond') && (!b || b.more));
    miss('hint', !off.has('hints') && names.length > 0 && hintUnread(k.menus, stat));
    miss('fill', !!short?.length && !readable);
    miss('skillPt', read.skillPt == null);
    return [
      {
        stat,
        plan: deadline?.fills.includes(stat) ? deadline.evalTurns : null,
        friendship,
        friends,
        bond: b && b.bond >= BOND_MIN ? b.bond : 0,
        bondMore: !!b && b.bond >= BOND_MIN && b.more,
        hint: k.hinted.includes(stat) ? hintReason(i, read) : null,
        fill: short && readable ? Object.values(fills).reduce((sum, x) => sum + x, 0) : null,
        fills,
        skillPt: read.skillPt,
        needPt,
        ...(coming ? { comingPt: coming } : {}),
        failRate: read.failRate,
        safeFail:
          friendship && !i.factorRun && LAST_CAMP_TURNS.includes(i.turn!.turn)
            ? lastCampFail
            : SAFE_FAIL,
        shown,
        ...(over ? { overCap: over } : {}),
        unknown,
      },
    ];
  });
  const pressed = facts.map((f) => f.stat);
  const unseen = (stats: readonly StatName[]) => stats.filter((s) => !pressed.includes(s));
  const hinted = names.length ? unseen(k.hinted) : [];
  const bordersKnown = STAT_KEYS.every((s) => friendshipOf(k.menus, s) != null);
  return {
    facts,
    friendly: unseen(k.friendly),
    bordersKnown,
    allKnown: bordersKnown && !(names.length && STAT_KEYS.some((s) => hintUnread(k.menus, s))),
    hinted: hinted.length ? { stats: hinted, names } : null,
  };
}

/**
 * 눌러 본 훈련마다 아는 것(`STAT_KEYS` 순). 끈 종류 없이, 권하는 말도 없이. mark = `!`가 뜸(남은 핵심 힌트가 있는지와 관계없이),
 * 못 읽었으면 null
 */
export function pressedFacts(i: AdviceInput): (TrainingFacts & { mark: boolean | null })[] {
  const menus = latest(i);
  const hinted = hintedTrainings(menus);
  return trainingFacts(i, new Set(), null).facts.map((f) => ({
    ...f,
    mark: hinted.includes(f.stat) || (hintUnread(menus, f.stat) ? null : false),
  }));
}

/** 단추로만 아는, 안 눌러 본 훈련: 우정 훈련(무지개 테두리)이거나 `!`가 뜸 */
export function litTrainings(i: AdviceInput) {
  const { menus, friendly, hinted } = known(i, new Set());
  return STAT_KEYS.filter((s) => !menus.some((r) => r.selected === s))
    .map((stat) => ({ stat, friendship: friendly.includes(stat), hint: hinted.includes(stat) }))
    .filter((x) => x.friendship || x.hint);
}

/** 비교 표에 우정·`!`를 더한다. 읽은 칸이 없으면 받은 그대로다 */
export function markComparison(
  c: TrainingComparison,
  i: AdviceInput,
  off: Off,
): TrainingComparison {
  const k = known(i, off);
  // 얼굴이 가려진 훈련이 0명처럼 보이지 않게 한다. 새 칸을 하나도 못 읽는 곳에서는 전과 같다
  const reading = k.menus.some(
    (r) => r.partners || r.hintButtons || r.friendshipButtons || r.island,
  );
  const bordered = k.menus.some((r) => r.friendshipButtons);
  const rows = c.rows.map((row) => {
    const read = off.has('bond') ? undefined : k.menus.find((r) => r.selected === row.stat);
    const b = read && bondCount(read, i.turn?.turn ?? 0);
    const bond = b?.bond ?? 0;
    const missed = !!read && (b ? b.more : reading);
    const lit = off.has('bond') ? false : friendshipOf(k.menus, row.stat);
    // 테두리를 읽는 인식이 모른다고 했으면 안 눌러 본 훈련에도 모름을 붙인다
    const friendship = lit ?? (bordered ? null : false);
    const marks: TrainingMarks = {
      friendship,
      bond,
      bondMore: bond > 0 && missed,
      bondUnknown: friendship === false && !bond && (missed || (reading && !!read && lit === null)),
      hint: k.hinted.includes(row.stat),
    };
    return friendship !== false || bond || marks.bondUnknown || marks.hint
      ? { ...row, marks }
      : row;
  });
  return { ...c, rows };
}
