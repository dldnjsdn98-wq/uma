/**
 * 지금 보일 추천(TRN-13). `state.ts`의 세션·인식 상태와 목표·공략 selector를 읽기만 한다.
 * 지금 화면에서 읽은 값이 아니면 쓰지 않는다: 연결이 없거나 멈췄으면 아무것도, 패널이 턴·스탯을 가렸으면 그 값을 쓰는 추천을 뺀다
 */
import { computed } from '@preact/signals';
import { trainingAdvice } from '@uma/domain/training-advice';
import { latestTurn, resolveScenario } from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { activeGuideTargets } from '@uma/feature-guides/selectors';
import { deckEvents, names, scenarios, skills, tiers } from '../data.ts';
import { cover, eventHeld, stalled } from '../frame-watch.ts';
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

/** 이벤트 화면에서는 선택지가 먼저다 */
const onEvent = computed(() => screenKind.value === 'training-event' || eventHeld.value);

export const adviceNow = computed<AdviceView[]>(() => {
  if (!adviceOn.value || !activeId.value) return [];
  if (!readHere.value || paused.value || stalled.value || onEvent.value) return [];
  const s = state.value;
  const profile = activeGoalProfile.value;
  return trainingAdvice({
    state: s,
    turn: cover.value === 'hud' ? null : latestTurn(s),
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
