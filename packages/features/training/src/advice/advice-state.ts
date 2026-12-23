/**
 * 지금 보일 추천(TRN-13). `state.ts`의 세션·인식 상태와 목표·공략 selector를 읽기만 한다.
 * 지금 화면에서 읽은 값이 아니면 쓰지 않는다: 연결이 없거나 멈췄으면 아무것도, 턴이 지났을 수 있으면 턴·스탯을 쓰는 추천을 뺀다
 */
import { computed, effect, signal, untracked } from '@preact/signals';
import { trainingAdvice } from '@uma/domain/training-advice';
import { latestTurn, resolveScenario } from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { activeGuideTargets } from '@uma/feature-guides/selectors';
import { deckEvents, names, scenarios, skills, tiers } from '../data.ts';
import { cover, eventHeld, hudRead, stalled } from '../frame-watch.ts';
import { gradeOf } from '../model.ts';
import { activeId, activeLog, live, paused, screenKind, settings, state } from '../state.ts';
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

export const adviceNow = computed<AdviceView[]>(() => {
  if (!adviceOn.value || !activeId.value) return [];
  if (!readHere.value || paused.value || stalled.value || onEvent.value) return [];
  const s = state.value;
  const profile = activeGoalProfile.value;
  return trainingAdvice({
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
  }).map((a) => adviceView(a, names.support));
});
