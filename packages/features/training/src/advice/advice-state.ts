/**
 * 지금 보일 추천(TRN-13). `state.ts`의 세션·인식 상태와 목표·공략 selector를 읽기만 한다.
 * 지금 화면에서 읽은 값이 아니면 쓰지 않는다: 연결이 없거나 멈췄으면 아무것도, 턴이 지났을 수 있으면 턴·스탯을 쓰는 추천을 뺀다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import {
  compareTrainings,
  shortfalls,
  trainingAdvice,
  type AdviceInput,
} from '@uma/domain/training-advice';
import { latestTurn, resolveScenario } from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { activeGuideTargets } from '@uma/feature-guides/selectors';
import { deckEvents, names, scenarios, skills, tiers } from '../data.ts';
import { cover, eventHeld, hudRead, stalled } from '../frame-watch.ts';
import { gradeOf } from '../model.ts';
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
import { menuReads, settleTrainingMenu } from './menu-reads.ts';
import { adviceView, type AdviceView } from './view.ts';

export const adviceOn = computed(() => settings.value.value.advice !== false);

export const setAdviceOn = (on: boolean): Promise<void> =>
  settings.update((s) => ({ ...s, advice: on })).catch(() => undefined);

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
  return cover.value === 'hud' && t?.turn !== readTurn.value ? null : t;
});

/** 이벤트 화면에서는 선택지가 먼저다 */
const onEvent = computed(() => screenKind.value === 'training-event' || eventHeld.value);

/** 추천에 쓰는 값. 보일 때가 아니면 null */
const input = computed<AdviceInput | null>(() => {
  if (!adviceOn.value || !activeId.value) return null;
  if (!readHere.value || paused.value || stalled.value || onEvent.value) return null;
  const s = state.value;
  if (s.ended) return null;
  const profile = activeGoalProfile.value;
  return {
    state: s,
    turn: turnNow.value,
    scenarioId: resolveScenario(s.deck.scenario, scenarios.value)?.id ?? null,
    trainee: s.deck.trainee,
    runnerCardId: profile?.goal?.runnerCardId ?? null,
    targetStats: activeGuideTargets.value?.stats ?? null,
    gradeOf: (id) => gradeOf(profile, id),
    skills: skills.value,
    tiers: tiers.value,
    events: deckEvents.value?.index ?? null,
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

/** 이번 턴에 눌러 본 훈련 비교. 턴을 모르거나 두 개 이상 눌러 보기 전에는 null */
export const compareNow = computed(() => {
  const i = input.value;
  return i?.turn ? compareTrainings(menuReads.value, shortfalls(i)) : null;
});

export const adviceNow = computed<AdviceView[]>(() => {
  if (!input.value) return [];
  const all = trainingAdvice(input.value);
  const compare = compareNow.value;
  if (!compare) return all.map((a) => adviceView(a, names.support));
  // 비교를 보이는 동안에는 하나만. 비교에 목표 칸이 있으면 모자란 스탯은 그것이 대신한다
  const filled = compare.rows.some((r) => r.status === 'read' && r.fill != null);
  const list = all.filter((a) => !(filled && a.kind === 'stat-gap')).slice(0, 1);
  return list.map((a) => adviceView(a, names.support));
});
