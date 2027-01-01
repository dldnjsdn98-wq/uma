/**
 * 지금 보일 추천(TRN-13). `state.ts`의 세션·인식 상태와 목표·공략 selector를 읽기만 한다.
 * 지금 화면에서 읽은 값이 아니면 쓰지 않는다: 연결이 없거나 멈췄으면 아무것도, 턴이 지났을 수 있으면 턴·스탯을 쓰는 추천을 뺀다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import {
  ADVICE_GROUPS,
  buildPlanChosen,
  compareTrainings,
  markComparison,
  scenarioPlan,
  shortfalls,
  specialReady,
  statRoom,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
} from '@uma/domain/training-advice';
import {
  DEBUT_TURN,
  latestTurn,
  racesInRow,
  resolveScenario,
  STAT_KEYS,
  usedFriendship,
} from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { activeGuideTargets, scenarioGimmicks } from '@uma/feature-guides/selectors';
import { catalog, deckEvents, names, races, scenarios, skills, tiers } from '../data.ts';
import { eventHeld, hudCovered, hudRead, stalled } from '../frame-watch.ts';
import { excludedKin, factorRun, missingRaw } from '../missing-state.ts';
import { gradeOf, shownGimmicks } from '../model.ts';
import { aptitudesNow } from '../run-aptitudes.ts';
import { skillBonusOf } from '../skill-bonus-data.ts';
import {
  activeId,
  activeLog,
  live,
  paused,
  recordMenu,
  screenKind,
  settings,
  state,
} from '../state.ts';
import { menuReads, settleTrainingMenu, specialGains, specialReading } from './menu-reads.ts';
import { planViews, type AdviceView, type AdviceWait } from './view.ts';

/** 사용자가 끈 추천 종류 */
export const adviceOff = computed<ReadonlySet<AdviceGroup>>(() => {
  const off = settings.value.value.adviceOff ?? [];
  return new Set(ADVICE_GROUPS.filter((g) => off.includes(g)));
});

/** 종류를 고를 수 있는지([추천 보기]를 끄면 고른 것을 기억만 한다) */
export const adviceChoosable = computed(() => settings.value.value.advice !== false);

/** 모두 끈 것은 [추천 보기]를 끈 것과 같다 */
export const adviceOn = computed(
  () => adviceChoosable.value && adviceOff.value.size < ADVICE_GROUPS.length,
);

/** 켤 때 켤 종류가 하나도 없으면 모두 켠다 */
export const setAdviceOn = (on: boolean): Promise<void> =>
  settings
    .update(({ adviceOff: off = [], ...s }) => {
      const none = ADVICE_GROUPS.every((g) => off.includes(g));
      return { ...s, advice: on, ...(off.length && !(on && none) ? { adviceOff: off } : {}) };
    })
    .catch(() => undefined);

/** 종류 하나를 켜고 끈다 */
export const setAdviceGroup = (group: AdviceGroup, on: boolean): Promise<void> =>
  settings
    .update((s) => {
      const off = (s.adviceOff ?? []).filter((g) => g !== group);
      return { ...s, adviceOff: on ? off : [...off, group] };
    })
    .catch(() => undefined);

/** 이 연결에서 HUD를 읽었는지. 다시 연결한 직후에는 끊기 전의 값이 남아 있다 */
const readHere = computed(() => {
  const conn = live.value?.conn;
  return !!conn && activeLog.value.some((e) => e.kind === 'hud' && e.key.startsWith(`${conn}:`));
});

/** 가리지 않은 육성 화면에서 마지막으로 읽은 턴 */
const readTurn = signal<number | null>(null);
effect(() => {
  const read = hudRead.value > 0;
  readTurn.value = read ? untracked(() => latestTurn(state.value)?.turn ?? null) : null;
});
/**
 * 지금 턴의 값. 패널이 턴·스탯을 덮으면 덮이기 직전의 값을 그대로 쓴다(버블을 펼치면 덮이는 일이 많다).
 * 덮인 채 턴만 새로 읽었으면 나머지는 앞 턴의 값이라 쓰지 않는다
 */
const turnNow = computed(() => {
  if (!hudRead.value) return null;
  const t = latestTurn(state.value);
  return hudCovered.value && t?.turn !== readTurn.value ? null : t;
});

/** 이벤트 화면에서는 선택지가 먼저다 */
const onEvent = computed(() => screenKind.value === 'training-event' || eventHeld.value);

/** 육성마의 팬 수 목표. 시나리오를 모르거나 시나리오가 목표를 따로 정하면 쓰지 않는다 */
const fanGoals = computed(() => {
  const { scenario, trainee } = state.value.deck;
  const found = resolveScenario(scenario, scenarios.value);
  const card = trainee ? catalog.value?.card(trainee) : undefined;
  return found && !found.ownGoals && card
    ? catalog.value?.character(card.characterId)?.fanGoals
    : undefined;
});

/** 지금 화면의 값으로 새 건설 계획을 골랐다고 아는지. 턴이 막 바뀌면 앞 턴에 눌러 본 훈련이 아직 남아 있어 이 턴의 것만 본다 */
const planSeen = computed(() => {
  const turn = latestTurn(state.value);
  return buildPlanChosen(
    turn,
    menuReads.value.filter((r) => r.turn === turn?.turn),
  );
});
/** 계획을 골랐다고 본 육성과 턴. 훈련 메뉴를 나오면 근거가 지워지지만, 고른 계획은 그 턴 안에서 없어지지 않는다 */
const chosenAt = signal<{ session: string; turn: number } | null>(null);

/** 이번 턴에 새 건설 계획을 이미 골랐는지 */
export const planChosen = computed(() => {
  const at = chosenAt.value;
  const turn = latestTurn(state.value)?.turn;
  return planSeen.value || (!!at && at.session === activeId.value && at.turn === turn);
});

/** 추천에 쓰는 값. 보일 때가 아니면 null */
export const adviceInput = computed<AdviceInput | null>(() => {
  if (!adviceOn.value || !activeId.value) return null;
  if (!readHere.value || paused.value || stalled.value || onEvent.value) return null;
  const s = state.value;
  if (s.ended) return null;
  const profile = activeGoalProfile.value;
  const scenarioId = resolveScenario(s.deck.scenario, scenarios.value)?.id ?? null;
  const turn = turnNow.value;
  return {
    state: s,
    turn,
    scenarioId,
    trainee: s.deck.trainee,
    runnerCardId: profile?.goal?.runnerCardId ?? null,
    targetStats: activeGuideTargets.value?.stats ?? null,
    gradeOf: (id) => gradeOf(profile, id),
    skills: skills.value,
    tiers: tiers.value,
    events: deckEvents.value?.index ?? null,
    menus: menuReads.value,
    specialReading: specialReading.value,
    specialGains: adviceOff.value.has('scenario') ? null : specialGains.value,
    missing: missingRaw.value,
    racesInRow: racesInRow(s),
    usedFriendship: usedFriendship(s),
    factorRun: factorRun.value,
    excluded: excludedKin.value,
    skillBonus: skillBonusOf(s.deck.supports),
    support: (id) => catalog.value?.support(id),
    races: races.value,
    fanGoals: fanGoals.value,
    // 카드가 숨은 기믹은 여기에도 없다. 마감을 미리 알리는 것은 이번 턴의 공략이 아니다
    gimmicks: shownGimmicks(scenarioGimmicks.value ?? [], {
      scenarioId,
      turn: turn?.turn ?? null,
      planChosen: planChosen.value,
    }).filter((g) => !g.deadline),
    aptitudes: aptitudesNow.value?.values ?? null,
  };
});

effect(() => {
  void hudRead.value;
  const session = activeId.value;
  untracked(() => {
    const turn = latestTurn(state.value)?.turn ?? null;
    for (const read of settleTrainingMenu(turn, session)) recordMenu(read, turn);
  });
});

// 위의 정리보다 뒤에 둔다: 육성이 바뀌면 앞 육성의 훈련을 먼저 지워야 새 육성의 근거로 적지 않는다
effect(() => {
  const session = activeId.value;
  const turn = latestTurn(state.value)?.turn;
  if (!planSeen.value || !session || turn == null) return;
  const had = chosenAt.peek();
  if (had?.session !== session || had.turn !== turn) chosenAt.value = { session, turn };
});

/** 이번 턴에 눌러 본 훈련 비교. 턴을 모르거나 두 개 이상 눌러 보기 전에는 null */
export const compareNow = computed(() => {
  const i = adviceInput.value;
  if (!i?.turn || adviceOff.value.has('compare')) return null;
  const ready = !adviceOff.value.has('scenario') && specialReady(i);
  const special = i.specialGains ?? (ready ? 'ready' : null);
  const c = compareTrainings(menuReads.value, shortfalls(i), special, statRoom(i.turn));
  return c && markComparison(c, i, adviceOff.value);
});

/** 시나리오의 값(3단계). 비교를 껐거나 하나만 눌러 봤어도 보인다. 다른 시나리오로 알면 남아 있는 무인도의 값이다 */
export const scenarioNow = computed(() => {
  const { turn, scenarioId } = adviceInput.value ?? {};
  if (!turn || adviceOff.value.has('scenario')) return null;
  if (scenarioId && scenarioId !== 'mujinto') return null;
  return scenarioPlan(menuReads.value, turn);
});

/** 이번 턴의 추천(표시용으로 바꾸기 전) */
export const planNow = computed(() =>
  adviceInput.value ? trainingAdvice(adviceInput.value, adviceOff.value) : null,
);

/** 이번 턴의 추천과 대안, 턴을 쓰지 않는 알림 */
export const adviceNow = computed<AdviceView[]>(() =>
  planNow.value
    ? planViews(planNow.value, {
        full: names.support,
        short: names.supportName,
      })
    : [],
);

/** 추천한 훈련이나 섬 특훈으로 오르는 양. 눌러 보며 읽은 그대로다 */
export const pickGains = computed<readonly (number | null)[] | null>(() => {
  const pick = planNow.value?.pick;
  if (pick?.kind === 'training')
    return menuReads.value.find((r) => r.selected === pick.facts.stat)?.gains ?? null;
  return pick?.kind === 'special' ? (specialGains.value?.gains ?? null) : null;
});

/** 훈련을 권하는 종류. 모두 끄면 눌러 봐도 추천이 없다 */
const PICKS_TRAINING: readonly AdviceGroup[] = ['stats', 'bond', 'hints', 'scenario', 'skills'];

/** 추천이 없는 까닭. 추천을 껐거나 지금 화면을 읽지 못하면 말하지 않는다 */
export const waitNow = computed<AdviceWait | null>(() => {
  const turn = adviceInput.value?.turn;
  if (PICKS_TRAINING.every((g) => adviceOff.value.has(g))) return null;
  if (!turn || turn.turn <= 0 || !planNow.value || planNow.value.pick) return null;
  const seen = new Set(menuReads.value.map((r) => r.selected)).size;
  if (turn.turnsLeft === 0 || (turn.turn === DEBUT_TURN && !seen)) return 'race';
  return !seen ? 'press' : seen < STAT_KEYS.length ? 'more' : 'none';
});
