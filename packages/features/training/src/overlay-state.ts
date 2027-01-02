/**
 * 오버레이 창 상태(TRN-05)와 화면에 같이 쓰는 파생 값(덱 줄, 지금 기믹). `state.ts`의 세션·인식 상태를 읽기만 하고,
 * 바뀔 때마다 오버레이 창·안드로이드 패널로 내용을 보낸다
 */
import { computed, effect, signal } from '@preact/signals';
import {
  choiceOutcome,
  latestRead,
  latestTurn,
  resolveScenario,
  type CarriedCells,
  type ChoiceOutcome,
} from '@uma/domain/training';
import {
  comingPt,
  directorBond,
  openBonds,
  pointGap,
  shortfalls,
  usesTargets,
} from '@uma/domain/training-advice';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { activeGuideTargets, scenarioGimmicks } from '@uma/feature-guides/selectors';
import { liveFound } from '@uma/feature-import/selectors';
import type { OverlayState } from '@uma/platform';
import { getPlatform, intents } from '@uma/runtime';
import { choiceDiag, planDiag, settingsDiag } from './advice/advice-diag.ts';
import {
  adviceInput,
  adviceNow,
  adviceOff,
  adviceOn,
  compareNow,
  pickGains,
  planChosen,
  planNow,
  scenarioNow,
  waitNow,
} from './advice/advice-state.ts';
import { menuReads } from './advice/menu-reads.ts';
import { askAi, askNow } from './ask/ask-state.ts';
import { buildNow } from './build-choice.ts';
import { knownFullBonds } from './bond-seen.ts';
import { choiceAdviceView, noChoiceText, type ChoiceAdviceView } from './choice-advice-view.ts';
import { catalog, deckEvents, names, races, scenarios, skills, tiers } from './data.ts';
import { awaitingTraining, cover, eventHeld, hudCovered, stalled } from './frame-watch.ts';
import { deckOffer } from './deck-match-state.ts';
import { deckSlotViews, type DeckSlotView } from './deck-view.ts';
import { inheritNow } from './inherit/inherit-state.ts';
import { excludedKin, factorRun, fromMain, missingRaw } from './missing-state.ts';
import { missingHintViews, type MissingHintView } from './missing-view.ts';
import { gimmickCards, gimmickScreenOf, gradeOf, type GimmickCard } from './model.ts';
import { listenOverlayActions } from './overlay-actions.ts';
import { overlaySnapshot, type OverlaySnapshot, type OverlayTrouble } from './overlay-model.ts';
import { pastOffer } from './past-plan.ts';
import { hintsUnchecked, joinOffer } from './join-deck.ts';
import { runPanelAction } from './panel-actions.ts';
import { resultOffer } from './result-factors.ts';
import { otherRunner } from './skill-owner.ts';
import {
  activeId,
  currentEventSaved,
  debugLog,
  diagOn,
  ended,
  live,
  liveDiag,
  myEventIndex,
  paused,
  ptSpent,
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
    individual: (id) => factorIndividuals.byId(id),
    skills: skills.value,
    profile: activeGoalProfile.value,
  }),
);

/** 덱의 서포트 여섯 장의 유형. 하나라도 모르면 null */
const deckTypes = computed(() => {
  const types = state.value.deck.supports.flatMap((id) =>
    id ? (catalog.value?.support(id)?.type ?? []) : [],
  );
  return types.length === 6 ? types : null;
});

/** 지금 기믹 시점인 공략 카드(TRN-08): 덱 설정의 시나리오 + 마지막 HUD 턴. 시나리오를 모르면 없음 */
export const gimmickNow = computed<GimmickCard[]>(() => {
  const s = state.value;
  const scenarioId = resolveScenario(s.deck.scenario, scenarios.value)?.id ?? null;
  if (!scenarioId) return [];
  return gimmickCards(scenarioGimmicks.value, {
    scenarioId,
    turn: latestTurn(s)?.turn ?? null,
    planChosen: planChosen.value,
    deckTypes: deckTypes.value,
    director: directorBond(s.menus),
    // 화면 기믹: 인식 중이고 그 화면이 떠 있을 때만
    screen: live.value ? gimmickScreenOf(screenKind.value) : null,
  });
});

/**
 * 지금 이벤트의 추천 선택지(TRN-15). [추천 보기]를 따른다.
 * 체력과 의욕은 이벤트 화면에서 읽은 것만 쓴다. 턴 기록의 값은 훈련이나 휴식 전의 것일 수 있다
 */
const choicePlan = computed<ChoiceOutcome | null>(() => {
  if (!activeId.value || !adviceOn.value) return null;
  const s = state.value;
  const profile = activeGoalProfile.value;
  const grade = (id: string) => gradeOf(profile, id);
  const scenarioId = resolveScenario(s.deck.scenario, scenarios.value)?.id ?? null;
  const target = {
    scenarioId,
    turn: latestRead(s),
    targetStats: activeGuideTargets.value?.stats ?? null,
    runnerCardId: profile?.goal?.runnerCardId ?? null,
    trainee: s.deck.trainee,
    factorRun: factorRun.value,
  };
  const gaps = shortfalls(target);
  return choiceOutcome({
    state: s,
    events: deckEvents.value?.index ?? null,
    tiers: tiers.value,
    gradeOf: grade,
    excluded: excludedKin.value,
    gimmicks: gimmickNow.value,
    ptGap: pointGap({
      state: s,
      skills: skills.value,
      tiers: tiers.value,
      gradeOf: grade,
      factorRun: factorRun.value,
      excluded: excludedKin.value,
      skillPt: latestRead(s)?.skillPt,
      coming: comingPt(scenarioId, latestTurn(s)?.turn),
    }),
    factorRun: factorRun.value,
    energy: s.current?.energy ?? null,
    mood: s.current?.mood ?? null,
    gaps,
    build: buildNow.value,
    gapsUnread: !gaps && !!target.targetStats && usesTargets(target),
    bonds: adviceOff.value.has('bond')
      ? null
      : openBonds({
          deck: s.deck.supports,
          support: (id) => catalog.value?.support(id),
          turn: latestTurn(s)?.turn,
          full: knownFullBonds.value,
        }),
  });
});
/** 그 표시용 값 */
export const choiceNow = computed<ChoiceAdviceView | null>(() => {
  const pick = choicePlan.value?.pick;
  return pick ? choiceAdviceView(pick) : null;
});
/** 견줬지만 권하지 않는 까닭. 게임 화면 위에는 넣지 않고 이벤트를 보여 주는 곳에만 쓴다 */
export const noChoiceNow = computed<string | null>(() => {
  const none = choicePlan.value?.none;
  return none ? noChoiceText(none) : null;
});

/** 못 받은 힌트(TRN-14)의 표시용 값 */
export const missingNow = computed<MissingHintView[]>(() =>
  missingHintViews(missingRaw.value, (id) => tiers.value?.byId(id)?.name, names, fromMain.value),
);

/** 화면을 읽지 못하는 까닭(T19b). 가져오기가 읽는 동안에는 그 카드가 알린다 */
export const troubleNow = computed<OverlayTrouble | null>(() => {
  if (liveFound.value.running) return null;
  if (!live.value) return ended.value && 'ended';
  if (paused.value) return null;
  if (stalled.value) return 'stalled';
  return otherRunner.value ? 'other' : awaitingTraining.value ? 'away' : null;
});

/** 패널이 가려 앞 턴의 값을 보이는 칸(D350). 가린 것이 아니면 곧 읽으니 알리지 않는다 */
export const carriedNow = computed<CarriedCells | null>(() =>
  hudCovered.value ? (latestTurn(state.value)?.carried ?? null) : null,
);

/** 이벤트 화면이 떠 있음. 패널이 제목을 덮어 화면을 못 알아보는 동안에도 보던 선택지는 그대로 둔다(D85) */
export const eventOnScreen = computed(
  () =>
    !state.value.ended &&
    (screenKind.value === 'training-event' || (screenKind.value === 'other' && eventHeld.value)),
);

const snapshot = computed<OverlaySnapshot>(() =>
  overlaySnapshot({
    state: activeId.value ? state.value : null,
    live: live.value ? (paused.value ? 'paused' : 'on') : 'off',
    // 안드로이드는 육성을 읽는 동안에도 가져오기가 함께 읽는다(D471)
    idle: state.value.ended || (!live.value && liveFound.value.running),
    eventOnScreen: eventOnScreen.value,
    // 끝낸 육성에는 이벤트가 없다
    cover: cover.value === 'event' && state.value.ended ? null : cover.value,
    carried: carriedNow.value,
    ptSpent: ptSpent.value,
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
    eventSaved: currentEventSaved.value,
    advice: adviceNow.value,
    gains: pickGains.value,
    wait: waitNow.value,
    compare: compareNow.value,
    scenario: scenarioNow.value,
    missing: missingNow.value,
    choice: choiceNow.value,
    noChoice: noChoiceNow.value,
    inherit: inheritNow.value,
    ask: askNow.value,
    trouble: troubleNow.value,
    deckOffer: deckOffer.value,
    joinOffer: joinOffer.value,
    unchecked: hintsUnchecked.value,
    pastOffer: pastOffer.value,
    result: resultOffer.value,
  }),
);

/**
 * 이번 턴의 추천의 진단 줄. 보일 추천이 없는 화면이면 null. 턴이 막 바뀌어 앞 턴에 눌러 본 훈련이 아직 남아 있는 사이의 추천은
 * 적지 않는다(`settleTrainingMenu`가 곧 지운다)
 */
const planLine = computed(() => {
  const plan = planNow.value;
  const turn = adviceInput.value?.turn?.turn ?? null;
  if (!plan || (turn != null && menuReads.value.some((r) => r.turn !== turn))) return null;
  return planDiag(plan, turn, races.value);
});
/**
 * 지금 이벤트의 추천 선택지나 추천이 없는 까닭의 진단 줄. 그 이벤트가 떠 있고 견줬을 때만: 이미 골랐거나 이벤트가 확실하지
 * 않으면 적지 않는다
 */
const choiceLine = computed(() => {
  const outcome = live.value && eventOnScreen.value ? choicePlan.value : null;
  const id = state.value.current?.eventId;
  return outcome && id ? choiceDiag(id, outcome) : null;
});
/** 추천의 설정과 자료의 진단 줄(D502). 연결이 없으면 추천도 없으니 null */
const settingsLine = computed(() =>
  live.value
    ? settingsDiag({ on: adviceOn.value, off: adviceOff.value, races: races.value.length })
    : null,
);
/**
 * 줄이 바뀔 때마다 한 번 남긴다. 가려졌다 같은 추천이 돌아오면 다시 남기지 않는다. 진단을 끄면 계산도 하지 않는다
 * @param scope 이것이 바뀌면 같은 줄도 다시 남긴다. 기본은 육성마다
 */
export function logChanges(
  line: { readonly value: string | null },
  scope: () => string | null | undefined = () => activeId.value,
): () => void {
  let last: string | null = null;
  return effect(() => {
    if (!diagOn.value) {
      last = null;
      return;
    }
    const now = line.value && `${scope()} ${line.value}`;
    if (!now || now === last) return;
    last = now;
    debugLog(line.value!);
  });
}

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
    if (a.type === 'ask-ai') void askAi();
    if (a.type === 'panel') runPanelAction(a.action);
  });
  const stop = effect(() => {
    // 닫혀 있으면 만들지도 않는다(D445)
    if (overlayState.value.open) overlay.publish('training', snapshot.value);
  });
  const offLogs = [
    logChanges(settingsLine, () => live.value?.conn),
    logChanges(planLine),
    logChanges(choiceLine),
  ];
  return () => {
    off();
    offActions();
    stop();
    for (const f of offLogs) f();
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
