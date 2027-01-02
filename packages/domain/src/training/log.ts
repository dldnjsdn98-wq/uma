/** 세션 기록 배열: 자동 기록 갱신(같은 key)과 순번 */
import type { TrainingPartner } from '@uma/schema/capture';
import { mergeCaps, mergeGoal, mergeInfirmary, mergeIsland } from './hud-goal.ts';
import type {
  DirectorGauge,
  MenuGains,
  TrainingEntry,
  TrainingEntryBody,
} from './session-types.ts';
import { isBeforeDebut, parseMood, parseTrainingDate, STAT_KEYS } from './text.ts';

export const AUTO_KINDS: ReadonlySet<TrainingEntryBody['kind']> = new Set([
  'hud',
  'event',
  'hint',
  'skill-seen',
  'deck-seen',
  'factor',
  'menu',
]);

export const isAuto = (e: Pick<TrainingEntry, 'kind'>): boolean => AUTO_KINDS.has(e.kind);

type EventEntry = Extract<TrainingEntry, { kind: 'event' }>;
/** 이벤트 하나에 남길 앞선 제목 수 */
const EARLIER_TITLES = 4;

/** 이벤트의 체력과 의욕: 앞서 읽은 것이 먼저. 의욕으로 풀리지 않는 글자는 읽은 것이 아니다(D442) */
function condition(before: EventEntry, now: EventEntry): Pick<EventEntry, 'energy' | 'moodText'> {
  const energy = before.energy ?? now.energy;
  const moodText = parseMood(before.moodText) ? before.moodText : (now.moodText ?? before.moodText);
  return { ...(energy != null ? { energy } : {}), ...(moodText ? { moodText } : {}) };
}

/** 같은 화면(key)의 이벤트를 다시 읽음. 뒤에 잘못 읽은 제목이 맞는 제목을 지우지 않게 앞의 것을 남긴다(D210) */
function mergeEvent(before: EventEntry, now: EventEntry): EventEntry {
  const titles = [before.title, ...(now.earlier ?? []), ...(before.earlier ?? [])];
  const earlier = [...new Set(titles)].filter((t): t is string => !!t && t !== now.title);
  return {
    ...now,
    ...(earlier.length ? { earlier: earlier.slice(0, EARLIER_TITLES) } : {}),
    // 체력과 의욕은 이벤트가 떴을 때의 값이다: 처음 읽은 것을 그대로 둔다
    ...condition(before, now),
  };
}

type Hud = Extract<TrainingEntry, { kind: 'hud' }>;

/**
 * 같은 턴의 체력과 의욕: 이번에 못 읽었으면 앞서 읽은 것을 남긴다(D367). 지능 훈련을 고르고 있으면 체력 막대가 회복 미리보기로 바뀌어
 * 체력을 읽지 못한다. 스탯이나 스킬 Pt가 달라졌으면 시기만 아직 안 바뀐 다음 턴일 수 있어 잇지 않는다(D350)
 */
function mergeCondition(before: Hud, next: Hud): Partial<Pick<Hud, 'energy' | 'moodText'>> {
  const day = (e: Hud) => e.dateText?.replace(/\s/g, '');
  const differs = <T>(now: T | null | undefined, was: T | null | undefined) =>
    now != null && was != null && now !== was;
  // 확인 수가 0인 칸은 이 화면에서 읽은 값이 아니라 견주지 않는다
  const cells = (e: Hud) => [
    ...e.stats.map((v, i) => (e.agree?.stats[i] === 0 ? null : v)),
    e.agree?.skillPt === 0 ? null : e.skillPt,
  ];
  const was = cells(before);
  // 남은 턴을 못 읽은 것은 다른 턴이라는 뜻이 아니다
  if (
    differs(day(next), day(before)) ||
    differs(next.turnsLeft, before.turnsLeft) ||
    cells(next).some((v, i) => differs(v, was[i]))
  )
    return {};
  return {
    energy: next.energy ?? before.energy,
    moodText: parseMood(next.moodText) ? next.moodText : (before.moodText ?? next.moodText),
  };
}

/** 시기가 다른 턴으로 바뀌었는지. 한쪽이라도 못 읽었으면 바뀐 것으로 보지 않는다 */
function periodChanged(before: Hud, next: Hud): boolean {
  const [was, now] = [before, next].map((e) =>
    isBeforeDebut(e.dateText) ? 0 : parseTrainingDate(e.dateText)?.turn,
  );
  return was != null && now != null && was !== now;
}

/**
 * 같은 화면(key)의 HUD를 다시 읽음. agree 0인 칸은 이번에 읽은 값이 아니므로(확인을 기다림, 패널에 가려짐), 앞에서 이 화면에서
 * 읽은 값이 있으면 그것을 남긴다. 확인 전의 HUD가 확인된 기록을 밀어내지 않게 한다(D134)
 */
function mergeHud(before: Hud, next: Hud): Hud {
  // 같은 턴에 목표 칸만 가려졌으면 앞서 읽은 것을 남긴다. 시기나 남은 턴이 다르면 다른 턴일 수 있어 잇지 않는다
  const sameTurn =
    (next.dateText ?? before.dateText) === before.dateText &&
    (next.turnsLeft ?? before.turnsLeft) === before.turnsLeft;
  const merged: Hud = {
    ...next,
    ...mergeCondition(before, next),
    ...(sameTurn ? mergeGoal(next.goal, before.goal) : {}),
    ...(sameTurn ? mergeIsland(next.islandMain, before.islandMain) : {}),
    ...(sameTurn ? mergeInfirmary(next.infirmary, before.infirmary) : {}),
    ...mergeCaps(next.statCaps, before.statCaps),
    ...(before.unspent && !next.unspent ? { unspent: before.unspent } : {}),
  };
  // 남은 턴이 있던 화면이 '실전'이 됐으면 시기만 아직 못 읽은 다음 턴이다: 이 턴을 레이스만 하는 턴으로 적지 않는다.
  // 시기까지 바뀌었으면 이 기록은 이미 다음 턴의 것이라 그대로 둔다(D438)
  const { raceDay: _, ...rest } = merged;
  const now: Hud =
    before.turnsLeft && merged.raceDay && !periodChanged(before, next) ? rest : merged;
  if (!before.agree || !now.agree) return now;
  const was = before.agree;
  const keep = now.agree.stats.map((a, i) => a === 0 && (was.stats[i] ?? 0) > 0);
  const keepPt = now.agree.skillPt === 0 && was.skillPt > 0;
  if (!keepPt && !keep.some(Boolean)) return now;
  return {
    ...now,
    stats: now.stats.map((v, i) => (keep[i] ? (before.stats[i] ?? null) : v)),
    skillPt: keepPt ? before.skillPt : now.skillPt,
    ...(keepPt && before.learnedPt ? { learnedPt: true as const } : {}),
    ...(keepPt ? { ptAt: before.ptAt ?? before.at } : {}),
    agree: {
      stats: now.agree.stats.map((a, i) => (keep[i] ? was.stats[i]! : a)),
      skillPt: keepPt ? was.skillPt : now.agree.skillPt,
    },
  };
}

/** 같은 key 자동 기록은 처음 자리에 최신 내용으로(갱신), 사용자 기록은 그대로 */
export function compactLog(entries: readonly TrainingEntry[]): TrainingEntry[] {
  const pos = new Map<string, number>();
  const out: TrainingEntry[] = [];
  for (const e of [...entries].sort((a, b) => a.seq - b.seq)) {
    if (isAuto(e)) {
      const i = pos.get(e.key);
      if (i !== undefined) {
        const before = out[i]!;
        const next =
          e.kind === 'hud' && before.kind === 'hud'
            ? mergeHud(before, e)
            : e.kind === 'event' && before.kind === 'event'
              ? mergeEvent(before, e)
              : e;
        out[i] = { ...next, seq: before.seq };
        continue;
      }
      pos.set(e.key, out.length);
    }
    out.push(e);
  }
  return out;
}

/**
 * 스킬을 산 뒤(B13)나 고르기 전에(D503) 스킬 화면에서 읽은 스킬 Pt를 마지막 육성 화면의 기록에 적을 것. 같은 key라 그 기록의 갱신이 된다: 나머지 칸은
 * 그대로이고, 그 뒤에 육성 화면에서 새로 읽으면 그 값이 된다. 육성 화면을 읽은 적이 없으면 null
 */
export function hudWithSkillPt(
  log: readonly TrainingEntry[],
  skillPt: number,
): { key: string; body: Extract<TrainingEntryBody, { kind: 'hud' }> } | null {
  const last = log.findLast((e) => e.kind === 'hud');
  if (!last) return null;
  const { seq: _, key, at: __, ptAt: ___, ...body } = last;
  // 산 뒤의 값이라 반 넘게 줄어도 잘못 읽은 것이 아니다: 두 번 읽은 것과 같이 본다
  const { agree, unspent = [] } = body;
  // 산 뒤로 육성 화면에서 새로 읽지 않았으면 지금 값은 읽은 것이 아니라 앞에서 이렇게 적은 것이다
  const read = body.learnedPt
    ? []
    : [{ skillPt: body.skillPt, ...(agree && { agree: agree.skillPt }) }];
  const stats = agree?.stats ?? body.stats.map(() => 1);
  return {
    key,
    body: {
      ...body,
      skillPt,
      learnedPt: true,
      unspent: [...unspent, ...read],
      agree: { stats, skillPt: 2 },
    },
  };
}

/** '스킬 획득 완료' 창에서 적은 기록(인식기의 key) */
export const LEARNED_KEY = /(^|:)(learned\d+):/;

/**
 * 스킬을 배운 뒤 스킬 Pt를 아직 다시 읽지 못했는지(D483)를 기록만으로 안다: 앱을 다시 켜도 배우기 전의 값을 지금 값으로 보지
 * 않는다(B19). latest = 지금 상태의 마지막 턴. 옛 턴을 고쳤거나 받아들이지 않은 값을 읽은 것은 읽은 것이 아니다
 */
export function ptSpentIn(
  log: readonly TrainingEntry[],
  latest: { turn: number; skillPt: number | null } | null,
): boolean {
  const now = latest?.skillPt ?? null;
  const learned = log
    .filter((e) => e.kind === 'skill-seen' && !!e.acquired && LEARNED_KEY.test(e.key))
    .map((e) => e.at);
  if (!learned.length) return false;
  const at = Math.max(...learned);
  return !log.some((e) => {
    if (e.kind !== 'hud' && e.kind !== 'set-turn') return false;
    if (e.skillPt == null || e.skillPt !== now) return false;
    if (e.kind === 'set-turn') return e.turn === latest?.turn && e.at > at;
    return e.agree?.skillPt !== 0 && (e.ptAt ?? e.at) > at;
  });
}

/** 이사장의 게이지. 이사장으로 알아본 얼굴이 없거나 게이지를 못 읽었으면 빈 목록 */
function directorOf(partners: readonly TrainingPartner[] | undefined): readonly DirectorGauge[] {
  const face = partners?.find((p) => p.npc === 'director');
  return face && (face.bond != null || face.band != null)
    ? [{ bond: face.bond, band: face.band }]
    : [];
}
const sameGauge = (a: DirectorGauge, b: DirectorGauge | undefined) =>
  a.bond === b?.bond && a.band === b.band;
/**
 * 읽은 게이지를 차례대로 잇는다. 나중 것으로 덮으면 앞뒤가 어긋난 것을 모른다. 같은 게이지는 처음과 마지막 자리만 남긴다: 무엇이 무엇보다
 * 먼저였는지는 그대로이고 목록은 늘어나지 않는다
 */
function joinGauges(
  before: readonly DirectorGauge[],
  next: readonly DirectorGauge[],
): readonly DirectorGauge[] {
  const all = [...before];
  for (const g of next) if (!sameGauge(g, all.at(-1))) all.push(g);
  if (all.length === before.length) return before;
  const at = (g: DirectorGauge) => (x: DirectorGauge) => sameGauge(x, g);
  return all.filter((g, i) => i === all.findIndex(at(g)) || i === all.findLastIndex(at(g)));
}

/**
 * 그 턴에 눌러 본 훈련에 하나를 더한다. 같은 훈련을 다시 읽었는데 이번에 못 읽은 칸이 있으면 앞에서 읽은 값을 둔다.
 * 달라진 것이 없으면 null(적을 것 없음)
 */
export function withMenuRead(
  reads: readonly MenuGains[],
  {
    selected,
    gains,
    skillPt,
    friendshipButtons,
    director: noted = [],
    partners,
  }: MenuGains & { partners?: readonly TrainingPartner[] },
): MenuGains[] | null {
  const was = reads.find((r) => r.selected === selected);
  // 테두리는 옅어져 '없음'으로 읽힐 때가 있어, 한 번 보았으면 그대로 둔다(D201)
  const lit = STAT_KEYS.map((_, k) => {
    const [now, before] = [friendshipButtons?.[k], was?.friendshipButtons?.[k]];
    return before || (now ?? before ?? null);
  });
  // 게이지는 그 턴의 모든 훈련을 통틀어 본 차례대로 맨 뒤의 훈련에 모은다. 훈련마다 두면 자리가 바뀔 때 앞뒤도 바뀐다
  const known = reads.flatMap((r) => r.director ?? []);
  const director = joinGauges(known, [...noted, ...directorOf(partners)]);
  const next: MenuGains = {
    selected,
    gains: gains.map((v, i) => v ?? was?.gains[i] ?? null),
    skillPt: skillPt ?? was?.skillPt ?? null,
    ...(lit.some((x) => x != null) ? { friendshipButtons: lit } : {}),
    ...(director.length ? { director } : {}),
  };
  if (
    was &&
    was.skillPt === next.skillPt &&
    next.gains.every((v, i) => v === was.gains[i]) &&
    lit.every((v, k) => v === (was.friendshipButtons?.[k] ?? null)) &&
    director === known
  )
    return null;
  return [...reads.filter((r) => r !== was).map(({ director: _, ...r }) => r), next];
}

/** 다음 기록 순번 */
export const nextSeq = (log: readonly TrainingEntry[]): number =>
  log.reduce((m, e) => Math.max(m, e.seq), 0) + 1;
