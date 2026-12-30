/** 읽은 기록 → 앱의 추천이 받는 값. 앱과 같은 재료를 쓰고, 모르는 것은 앱이 못 읽은 것과 같이 넘긴다 */
import { activeGimmicks } from '@uma/domain/guides';
import {
  findRace,
  matchEventTitle,
  missingHints,
  racesInRow,
  replay,
  STAT_KEYS,
  textKey,
  type ChoiceAdviceInput,
  type EventIndex,
  type TrainingEntry,
  type TrainingEntryBody,
  type TrainingState,
} from '@uma/domain/training';
import {
  comingPt,
  openBonds,
  pointGap,
  shortfalls,
  type AdviceInput,
  type TrainingMenuRead,
} from '@uma/domain/training-advice';
import type { TrainingPartner } from '@uma/schema/capture';
import type { GameData } from './names.ts';
import type { EventRow, Run, TrainingRow, TurnRow } from './run.ts';
import type { Placed, Timeline } from './timeline.ts';

export interface Context {
  run: Run;
  timeline: Timeline;
  events: EventIndex;
  data: GameData;
  /** 실제로 나간 레이스를 출주표로 넣는다 */
  entries: boolean;
}

/** 앱(`replay.ts`)이 제목을 확실하다고 보는 점수 */
const SURE_TITLE = 0.85;

/** 이벤트.csv의 줄 → 대조표의 이벤트 id. 카드를 적었으면 그 카드의 것만 본다. 하나로 좁혀지지 않으면 null */
export function eventIdOf({ events, run }: Pick<Context, 'events' | 'run'>, e: EventRow) {
  const key = textKey(e.title);
  const found = events.all.filter((x) => x.key === key);
  const ids = (list: typeof found) => (list.length === 1 ? list[0]!.event.id : null);
  if (e.card) {
    const { kind, id } = e.card;
    const its = found.filter((x) => x.owner.kind === kind && 'id' in x.owner && x.owner.id === id);
    if (its.length) return ids(its);
  }
  const deck = found.filter((x) => x.owner.kind === 'support' && run.supports.includes(x.owner.id));
  if (found.length) return ids(deck.length ? deck : found);
  // 화면에서 읽어 한두 글자가 다르다: 앱처럼 뚜렷이 가까운 것이 하나일 때만
  const near = matchEventTitle(events, e.title);
  return near.length === 1 && near[0]!.score > SURE_TITLE ? near[0]!.id : null;
}

const MINUTE = 60_000;

/**
 * 자리 `at`까지의 상태. event를 주면 그 이벤트가 지금 떠 있다: 그보다 먼저 일어난 것만 넣고, 그 이벤트로 받은 힌트는 넣지 않는다
 */
function stateAt(c: Context, at: number, event?: Placed<EventRow>): TrainingState {
  const { run, timeline, data } = c;
  const timed: { at: number; time: number; body: TrainingEntryBody; key?: string }[] = [];
  const add = (p: number, time: number | null, body: TrainingEntryBody, key?: string) =>
    timed.push({ at: p, time: time ?? Infinity, body, ...(key ? { key } : {}) });
  const before = (p: Placed<{ time: number | null }>) => {
    if (!event) return p.at <= at;
    if (p.at !== event.at) return p.at < event.at;
    return p.row.time != null && event.row.time != null && p.row.time < event.row.time;
  };
  run.turns.forEach((t, k) => {
    if (t.turn == null || 2 * k > at) return;
    const { turn, stats, skillPt, mood } = t;
    add(2 * k, -1, { kind: 'set-turn', turn, stats: [...stats], skillPt, mood });
  });
  const show = (e: EventRow, p: number, k: number) => {
    const key = `event:${k}`;
    const { energy, choices, title } = e;
    add(p, e.time, { kind: 'event', title, choices, ...(energy != null && { energy }) }, key);
    const eventId = eventIdOf(c, e);
    if (eventId) add(p, e.time, { kind: 'assign-event', target: key, eventId });
  };
  timeline.events.forEach((p, k) => {
    if (p !== event && before(p)) show(p.row, p.at, k);
  });
  for (const p of timeline.skills) {
    const { skillId, kind, hintLv } = p.row;
    if (!skillId || !before(p)) continue;
    if (kind === 'learn') add(p.at, p.row.time, { kind: 'set-acquired', skillId, acquired: true });
    else if (hintLv != null) add(p.at, p.row.time, { kind: 'set-hint', skillId, hintLv });
  }
  timed.sort((a, b) => a.at - b.at || (a.time === b.time ? 0 : a.time - b.time));
  // 맨 뒤에 적은 것이 지금 뜬 이벤트다
  if (event) show(event.row, event.at, timeline.events.indexOf(event));
  const { trainee, supports, scenario } = run;
  const bodies: { body: TrainingEntryBody; key?: string }[] = [
    { body: { kind: 'deck', deck: { trainee, supports, scenario: scenario?.id ?? null } } },
    { body: { kind: 'set-purpose', purpose: run.purpose } },
    ...(c.entries ? [{ body: { kind: 'race-entries' as const, entries: entriesOf(c) } }] : []),
    ...timed,
  ];
  return replay(
    bodies.map(
      ({ body, key }, i) =>
        ({ ...body, key: key ?? `m:${i}`, seq: i + 1, at: i * MINUTE }) as TrainingEntry,
    ),
    { events: c.events, skills: data.skills, tiers: data.tiers },
  );
}

/** 실제로 나간 레이스. 자료의 이름과 다르면 이름 그대로 둔다(추천은 그 턴에 있는지만 본다) */
const entriesOf = ({ run, data }: Context) =>
  run.turns.flatMap(({ turn, action, target }) => {
    if (turn == null || action !== '레이스') return [];
    const race = findRace(data.races, target, turn);
    return [{ turn, raceId: race?.id ?? (target || '모름') }];
  });

/** 핵심 스킬: 유튜버가 꼭 받겠다고 말한 것 */
const gradeOf = (run: Run) => (id: string) => (run.coreSkills.includes(id) ? 'core' : null);

/** 눌러 본 훈련의 얼굴. 수만 알므로 추천이 세는 만큼만 만든다. 하나라도 모르면 못 읽은 얼굴을 넣는다 */
function partnersOf(t: TrainingRow, data: GameData): TrainingPartner[] | undefined {
  const friends = t.friends ?? (t.friendship === false ? 0 : null);
  if (friends == null) return undefined;
  const face = (over: Partial<TrainingPartner>): TrainingPartner => ({
    type: t.stat,
    bond: 100,
    band: 'orange',
    hint: t.hint === null ? null : false,
    friendship: false,
    ...over,
  });
  const faces = [
    ...Array.from({ length: friends }, () => face({ friendship: true })),
    ...Array.from({ length: t.bond ?? 0 }, () => face({ bond: 20, band: 'blue' })),
  ];
  if (t.bond == null) faces.push(face({ bond: null, band: null }));
  if (t.hint) {
    // 누가 주는지 모르면 유형을 모르는 얼굴이다
    const types = t.hintCards.map((id) => data.catalog.support(id)?.type ?? null);
    for (const type of types.length ? types : [null])
      faces.push(face({ type: type as TrainingPartner['type'], hint: true }));
  }
  return faces;
}

/** 골라져 있지만 값을 모르는 훈련. 아무것도 읽지 못했으므로 어느 훈련으로 두든 추천의 이유가 되지 않는다 */
const UNREAD: TrainingRow = {
  stat: 'speed',
  pressed: true,
  gains: [null, null, null, null, null],
  skillPt: null,
  failRate: null,
  friendship: null,
  friends: null,
  bond: null,
  hint: null,
  hintCards: [],
  build: { gain: null, left: null, goal: null },
};

/** 눌러 본 훈련마다 앱이 훈련 메뉴에서 읽었을 값 */
function menusOf(t: TurnRow, island: boolean, data: GameData): TrainingMenuRead[] {
  const button = (of: (r: TrainingRow) => boolean | null) =>
    STAT_KEYS.map((s) => {
      const r = t.trainings.find((x) => x.stat === s);
      return r ? of(r) : null;
    });
  const hintButtons = button((r) => r.hint);
  const friendshipButtons = button((r) => r.friendship);
  const { state, friends, hint } = t.special;
  const pressed = t.trainings.filter((r) => r.pressed);
  // 메뉴를 열면 훈련 하나는 늘 골라져 있어, 앱은 누른 훈련을 적지 않은 턴에도 섬 특훈 단추와 평가회까지의 턴을 안다
  const opened = pressed.length > 0 || !island || (state == null && t.evalTurns == null);
  return (opened ? pressed : [UNREAD]).map((r) => {
    const partners = partnersOf(r, data);
    const { gain, left, goal } = r.build;
    const done = goal === 'done';
    const build = {
      gain,
      left: done ? null : left,
      goal: done ? null : goal,
      done: goal === null ? null : done,
      evalTurns: t.evalTurns,
    };
    const ready = state === 'ready';
    return {
      selected: r.stat,
      gains: r.gains,
      skillPt: r.skillPt,
      failRate: r.failRate,
      hintButtons,
      friendshipButtons,
      ...(partners && { partners }),
      ...(island && Object.values(build).some((v) => v != null) && { island: build }),
      ...(island &&
        state && {
          islandSpecial: { state, friends: ready ? friends : null, hint: ready ? hint : null },
        }),
    };
  });
}

/** 그 턴에 보이는 시나리오 공략 */
const gimmicksAt = ({ run, data }: Context, turn: number | null) =>
  activeGimmicks(data.gimmicks, {
    scenarioId: run.scenario?.id ?? null,
    turn,
    screen: null,
  }).filter((g) => g.choices.length > 0);

const targetsOf = ({ purpose, targets, trainee }: Run) => ({
  targetStats: targets,
  // 유튜버의 목표 스탯은 이 육성마의 것이다
  runnerCardId: targets ? trainee : null,
  trainee,
  factorRun: purpose === 'factor',
});

/**
 * 앱이 화면에서 읽어 기록에 남기는 턴의 값(체력, 남은 턴, 목표 칸, 눌러 본 훈련)을 채운다. 손으로 적는 기록(`set-turn`)에는 그 칸이
 * 없어, 레이스를 뛴 턴과 팬 수를 앱만큼 알지 못한다. k번째 턴까지만 넣는다
 */
function withSeen(state: TrainingState, { run }: Context, k: number): TrainingState {
  const rows = new Map(
    run.turns.slice(0, k + 1).flatMap((t) => (t.turn == null ? [] : [[t.turn, t]])),
  );
  const menus: TrainingState['menus'] = { ...state.menus };
  for (const [turn, t] of rows)
    menus[turn] = t.trainings
      .filter((x) => x.pressed)
      .map((x) => ({ selected: x.stat, gains: [...x.gains], skillPt: x.skillPt }) as never);
  const turns = state.turns.map((snap) => {
    const t = rows.get(snap.turn);
    if (!t) return snap;
    const { energy, turnsLeft, goal } = t;
    return {
      ...snap,
      energy,
      turnsLeft,
      ...(turnsLeft === 0 ? { raceDay: true as const } : {}),
      ...(goal ? { goal } : {}),
    };
  });
  return { ...state, turns, menus };
}

/** k번째 턴의 행동을 고를 때 */
export function adviceInput(c: Context, k: number): AdviceInput {
  const { run, data } = c;
  const t = run.turns[k]!;
  const state = withSeen(stateAt(c, 2 * k), c, k);
  const { turn, turnsLeft, stats, skillPt, mood, energy, goal, plan } = t;
  const card = run.trainee ? data.catalog.card(run.trainee) : undefined;
  return {
    state,
    turn:
      turn == null
        ? null
        : {
            turn,
            turnsLeft,
            stats,
            skillPt,
            mood,
            energy,
            ...(goal && { goal }),
            // [레이스] 단추의 상승량은 자료에 없다
            ...(plan && { islandMain: { ...plan, raceGain: null } }),
          },
    scenarioId: run.scenario?.id ?? null,
    ...targetsOf(run),
    gradeOf: gradeOf(run),
    skills: data.skills,
    tiers: data.tiers,
    events: c.events,
    menus: menusOf(t, run.scenario?.id === 'mujinto', data),
    missing: missingHints({
      state,
      support: (id) => data.catalog.support(id),
      card: (id) => data.catalog.card(id),
      events: c.events,
      skills: data.tiers,
      gradeOf: gradeOf(run),
    }),
    support: (id) => data.catalog.support(id),
    races: data.races,
    // 자료의 시나리오(무인도)는 육성마의 목표를 쓴다
    fanGoals: card && data.catalog.character(card.characterId)?.fanGoals,
    aptitudes: card?.aptitudes ?? null,
    racesInRow: racesInRow(state),
    gimmicks: gimmicksAt(c, turn),
  };
}

/** 이벤트의 선택지를 고를 때 */
export function choiceInput(c: Context, event: Placed<EventRow>): ChoiceAdviceInput {
  const { run, data } = c;
  const state = stateAt(c, event.at, event);
  const last = run.turns.findLast((t, k) => 2 * k <= event.at && t.turn != null);
  const { energy, mood } = event.row;
  return {
    state,
    events: c.events,
    tiers: data.tiers,
    gradeOf: gradeOf(run),
    gimmicks: gimmicksAt(c, event.row.turn ?? last?.turn ?? null),
    energy,
    mood,
    gaps: shortfalls({
      scenarioId: run.scenario?.id ?? null,
      ...targetsOf(run),
      turn: last ? { ...last, turn: last.turn!, goal: undefined } : null,
    } as Parameters<typeof shortfalls>[0]),
    ptGap: pointGap({
      state,
      skills: data.skills,
      tiers: data.tiers,
      gradeOf: gradeOf(run),
      factorRun: run.purpose === 'factor',
      skillPt: last?.skillPt,
      coming: comingPt(run.scenario?.id, last?.turn ?? undefined),
    }),
    factorRun: run.purpose === 'factor',
    // 어느 카드의 우정이 찼는지는 자료에 없다: 앱보다 조금 더 권할 수 있다
    bonds: openBonds({
      deck: state.deck.supports,
      support: (id) => data.catalog.support(id),
      turn: event.row.turn ?? last?.turn,
    }),
  };
}
