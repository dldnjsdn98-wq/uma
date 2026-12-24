/**
 * 오버레이 창 상태(TRN-05)와 화면에 같이 쓰는 파생 값(덱 줄, 지금 기믹). `state.ts`의 세션·인식 상태를 읽기만 하고,
 * 바뀔 때마다 오버레이 창·안드로이드 패널로 내용을 보낸다
 */
import { computed, effect, signal } from '@preact/signals';
import { isFactorRun, latestTurn, missingHints, resolveScenario } from '@uma/domain/training';
import { deckSelection, factorExcluded } from '@uma/feature-deck/selectors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { scenarioGimmicks } from '@uma/feature-guides/selectors';
import type { OverlayState } from '@uma/platform';
import { getPlatform, intents } from '@uma/runtime';
import { adviceNow, compareNow } from './advice/advice-state.ts';
import { catalog, deckEvents, names, scenarios, skills, tiers } from './data.ts';
import { cover, eventHeld } from './frame-watch.ts';
import { deckSlotViews, type DeckSlotView } from './deck-view.ts';
import { missingHintViews, type MissingHintView } from './missing-view.ts';
import { gimmickCards, gimmickScreenOf, gradeOf, type GimmickCard } from './model.ts';
import { listenOverlayActions } from './overlay-actions.ts';
import { overlaySnapshot, type OverlaySnapshot } from './overlay-model.ts';
import {
  activeId,
  live,
  liveDiag,
  myEventIndex,
  paused,
  screenKind,
  settings,
  state,
} from './state.ts';

export const overlayState = signal<OverlayState>({ open: false, clickThrough: false });

/** 덱 줄(TRN-09): 칸 9개와 칸마다의 스킬. 부모는 연결한 인자 개체가 있을 때만 */
export const deckSlots = computed<DeckSlotView[]>(() =>
  deckSlotViews({
    state: state.value,
    card: (id) => catalog.value?.card(id),
    support: (id) => catalog.value?.support(id),
    individual: (id) => factorIndividuals.byId(id)?.factors,
    skills: skills.value,
    profile: activeGoalProfile.value,
  }),
);

/** 지금 기믹 시점인 공략 카드(TRN-08): 덱 설정의 시나리오 + 마지막 HUD 턴. 시나리오를 모르면 없음 */
export const gimmickNow = computed<GimmickCard[]>(() => {
  const s = state.value;
  const scenarioId = resolveScenario(s.deck.scenario, scenarios.value)?.id ?? null;
  if (!scenarioId) return [];
  return gimmickCards(scenarioGimmicks.value, {
    scenarioId,
    turn: latestTurn(s)?.turn ?? null,
    // 화면 기믹: 인식 중이고 그 화면이 떠 있을 때만
    screen: live.value ? gimmickScreenOf(screenKind.value) : null,
  });
});

/** 못 받은 힌트(TRN-14). 인자작에서 뺀 스킬은 지금 육성이 인자작일 때만 뺀다: 본육성에서는 오히려 필요하다 */
export const missingNow = computed<MissingHintView[]>(() => {
  const s = state.value;
  const [view, index, profile] = [catalog.value, tiers.value, activeGoalProfile.value];
  if (!activeId.value || !view || !index) return [];
  const excluded = isFactorRun(s, deckSelection.value) ? factorExcluded.value?.skillIds : null;
  const list = missingHints({
    state: s,
    support: (id) => view.support(id),
    card: (id) => view.card(id),
    events: deckEvents.value?.index ?? null,
    skills: index,
    gradeOf: (id) => gradeOf(profile, id),
    ...(excluded ? { excluded } : {}),
  });
  return missingHintViews(list, (id) => index.byId(id)?.name, names);
});

const snapshot = computed<OverlaySnapshot>(() =>
  overlaySnapshot({
    state: activeId.value ? state.value : null,
    live: live.value ? (paused.value ? 'paused' : 'on') : 'off',
    // 패널이 제목을 덮어 화면을 못 알아보는 동안에도 보던 선택지는 그대로 둔다(D85)
    eventOnScreen:
      !state.value.ended &&
      (screenKind.value === 'training-event' || (screenKind.value === 'other' && eventHeld.value)),
    cover: cover.value,
    events: deckEvents.value?.index ?? null,
    skills: skills.value,
    tiers: tiers.value,
    profile: activeGoalProfile.value,
    names,
    attribution: deckEvents.value?.attribution ?? null,
    diag: liveDiag.value,
    deck: activeId.value ? deckSlots.value : null,
    gimmicks: activeId.value ? gimmickNow.value : null,
    myEvents: myEventIndex.value,
    advice: adviceNow.value,
    compare: compareNow.value,
    missing: missingNow.value,
  }),
);

let overlayWired = false;
/** 오버레이 상태 구독과 내용 보내기(앱 시작 때 한 번) */
export function wireOverlay(): (() => void) | undefined {
  const overlay = getPlatform().overlay;
  if (!overlay || overlayWired) return undefined;
  overlayWired = true;
  const off = overlay.onState((s) => (overlayState.value = s));
  // 데스크톱 오버레이 창의 [이 이벤트 저장](TRN-10): training 안에서만 쓰는 같은 출처 채널
  const offActions = listenOverlayActions((a) => {
    if (a.type === 'save-event') void intents.send('training.saveUnknownEvent', {});
    if (a.type === 'resume') void intents.send('training.setPaused', { paused: false });
  });
  const stop = effect(() => {
    const snap = snapshot.value;
    if (overlayState.value.open) overlay.publish('training', snap);
  });
  return () => {
    off();
    offActions();
    stop();
    overlayWired = false;
  };
}

export async function toggleOverlay(open: boolean): Promise<void> {
  const overlay = getPlatform().overlay;
  if (!overlay) return;
  if (open) await overlay.open('training', { clickThrough: settings.value.value.clickThrough });
  else await overlay.close();
}

export async function setClickThrough(on: boolean): Promise<void> {
  await settings.update((s) => ({ ...s, clickThrough: on })).catch(() => undefined);
  await getPlatform().overlay?.setClickThrough(on);
}
