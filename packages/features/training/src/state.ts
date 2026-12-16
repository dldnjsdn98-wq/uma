/**
 * 육성 도우미 화면 상태(TRN-01~06). 모듈 수준 시그널이라 화면을 오가도 인식이 이어진다.
 *
 * - 세션 = 기록(log). 상태는 언제나 `replay(log, 대조표)`로 다시 만든다(이벤트 소싱, domain/training).
 * - 화면 인식 사건은 기록이 되고(같은 key는 갱신), 사용자 수정도 기록이 된다(거절·지정·표시).
 * - 프레임은 Worker 메모리에서만 처리하고 저장·전송하지 않는다. 저장되는 것은 읽은 글자·숫자뿐이다.
 */
import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { createId, createLogger } from '@uma/core';
import {
  createCapturePipeline,
  createRecognizerRegistry,
  diagText,
  loadScreenProfiles,
  registerTrainingRecognizers,
  toFrameDiag,
  frameLogLine,
  candidatesLogLine,
  type AndroidGameArea,
  type CapturePipeline,
  type FrameDiag,
  type FrameSource,
  type NormRect,
  type ScreenKind,
} from '@uma/capture';
import { appSettings } from '@uma/feature-shell/selectors';
import {
  compactLog,
  EMPTY_DECK,
  entryFromRecognition,
  isNewRun,
  NEW_RUN_FRAMES,
  hintsForBudget,
  latestTurn,
  resolveScenario,
  nextSeq,
  replay,
  type TrainingDeck,
  type TrainingEntry,
  type TrainingEntryBody,
  type TitleOwner,
  type TrainingState,
  buildMyEventIndex,
  cleanMyEvent,
  draftMyEvent,
  matchEventTitle,
  myEventsInData,
  type MyEvent,
  type MyEventDraft,
  type MyEventIndex,
} from '@uma/domain/training';
import { ASSET_BASE, getPlatform, intents, keyedStore, persisted } from '@uma/runtime';
import { absoluteAssetBase, frameAnalyzerClient } from '@uma/workers/vision';
import { ocrEngine } from '@uma/workers/ocr';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { scenarioGimmicks } from '@uma/feature-guides/selectors';
import type { OverlayState } from '@uma/platform';
import {
  catalog,
  scenarios,
  deckEvents,
  loadBase,
  loadDeckEvents,
  loadTitleLookup,
  names,
  skillNames,
  skills,
  titleLookup,
  type ExtraOwners,
} from './data.ts';
import {
  deckSlotViews,
  gimmickCards,
  gimmickScreenOf,
  type GimmickCard,
  matchDiag,
  overlaySnapshot,
  summarize,
  type DeckSlotView,
  type OverlaySnapshot,
} from './model.ts';
import { listenOverlayActions } from './overlay-actions.ts';
import {
  myEventsStore,
  sessionsStore,
  settingsStore,
  type TrainingSessionRecord,
} from './store.ts';

const log = createLogger('training');

export const settings = persisted(settingsStore);

// ── 세션 기록 ───────────────────────────────────────────────────────────────

/** 저장된 세션 목록(요약 표시용, 최신순) */
export const records = signal<TrainingSessionRecord[]>([]);
export const recordsLoaded = signal(false);
/** 지금 보는 세션 */
export const activeId = signal<string | null>(null);
export const activeLog = signal<TrainingEntry[]>([]);
let activeCreatedAt = '';

// ── 내 이벤트 기록(TRN-10) ─────────────────────────────────────────────────

/** 내 이벤트 기록(최근 고친 순). 기기 저장소 training.myEvents */
export const myEvents = signal<MyEvent[]>([]);
export const myEventIndex = computed<MyEventIndex>(() => buildMyEventIndex(myEvents.value));
const myStore = () => keyedStore(myEventsStore);

export async function loadMyEvents(): Promise<void> {
  try {
    const list = await myStore().list();
    myEvents.value = list
      .map((x) => x.value)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (e) {
    log.warn('내 이벤트 기록 읽기 실패', e instanceof Error ? e.name : 'error');
  }
}

/** 저장(새로 또는 고침). 자동으로 부르지 않는다: 사용자가 [이 이벤트 저장]·[저장]을 눌렀을 때만 */
export async function saveMyEvent(e: MyEvent): Promise<void> {
  const next = cleanMyEvent({ ...e, updatedAt: new Date().toISOString() });
  await myStore().put(next.id, next);
  myEvents.value = [next, ...myEvents.value.filter((x) => x.id !== next.id)];
}

export async function deleteMyEvent(id: string): Promise<void> {
  await myStore().delete(id);
  myEvents.value = myEvents.value.filter((x) => x.id !== id);
}

/** 지금 이벤트(데이터에서 못 찾음)의 저장 초안. 시나리오는 덱 설정 값 */
export const myEventDraft = computed<MyEventDraft | null>(() =>
  draftMyEvent(state.value, {
    scenarioId: resolveScenario(state.value.deck.scenario, scenarios.value)?.id ?? null,
  }),
);

/**
 * 저장 대화상자를 연 대상 이벤트(기록 key). 열림 = 그 이벤트가 아직 지금 이벤트이고 저장 초안이 있을 때.
 * 다음 이벤트로 넘어가거나 데이터·내 기록에 맞아 초안이 없어지면 닫히고, 나중에 저절로 다시 열리지 않는다(리뷰 #126)
 */
export const saveEventFor = signal<string | null>(null);
export const saveEventOpen = computed(
  () =>
    saveEventFor.value !== null &&
    myEventDraft.value !== null &&
    state.value.current?.key === saveEventFor.value,
);
effect(() => {
  if (saveEventFor.value !== null && !saveEventOpen.value) saveEventFor.value = null;
});
/** 저장할 이벤트가 있으면 대화상자를 연다(자동 저장 아님) */
export function requestSaveEvent(): void {
  const key = state.value.current?.key ?? null;
  if (key && myEventDraft.value) saveEventFor.value = key;
}
export function closeSaveEvent(): void {
  saveEventFor.value = null;
}

/** 새 기록 저장(정리·id·시각을 붙임) */
export async function saveNewMyEvent(e: MyEvent): Promise<MyEvent> {
  const now = new Date().toISOString();
  const rec = cleanMyEvent({ ...e, id: createId('myev'), savedAt: now, updatedAt: now });
  await saveMyEvent(rec);
  return rec;
}

/**
 * 내 기록으로 잘못 맞춘 이벤트(리뷰 #126): 이 이벤트는 대조하지 않게 하고(assign-event null) 새로 저장 대화상자를 연다
 */
export function notThisMyEvent(): void {
  const key = state.value.current?.key;
  if (!key) return;
  assignEvent(key, null);
  requestSaveEvent();
}

/**
 * 공개 데이터에 같은 제목이 생긴 내 기록 id(데이터 우선, 기록은 지우지 않고 '데이터에 있음'만 표시).
 * 덱 대조표(공통 이벤트 포함)와 전체 제목 색인으로 본다. 색인은 목록을 열 때 불러온다
 */
export const myEventsInDataIds = computed<Set<string>>(() => {
  const idx = deckEvents.value?.index ?? null;
  const lookup = titleLookup.value;
  return myEventsInData(
    myEvents.value,
    (t) =>
      (idx ? matchEventTitle(idx, t).some((x) => x.score >= 0.8) : false) ||
      (lookup ? lookup(t).length > 0 : false),
  );
});

export const state = computed<TrainingState>(() =>
  replay(activeLog.value, {
    events: deckEvents.value?.index ?? null,
    skills: skills.value,
    myEvents: myEventIndex.value,
  }),
);

const sessions = () => keyedStore(sessionsStore);

export async function loadRecords(): Promise<void> {
  try {
    const list = await sessions().list();
    records.value = list.map((x) => x.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (e) {
    log.warn('기록 읽기 실패', e instanceof Error ? e.name : 'error');
  }
  recordsLoaded.value = true;
}

/** 앱 시작 때 한 번: 기록 목록·지난번 세션 복원, 덱이 바뀌면 이벤트 대조표 */
export async function initTraining(): Promise<void> {
  void loadBase();
  void loadMyEvents();
  // 백업 복원 등으로 바뀌면 다시 읽는다
  myStore().subscribe(() => void loadMyEvents());
  sessions().subscribe(() => void reloadFromStore());
  await loadRecords();
  if (!settings.loaded.value) await settings.reload();
  const id = settings.value.value.activeId;
  if (id && !activeId.value) await openSession(id);
}

/** 제목 원문 → 색인 대조 결과(같은 원문을 다시 대조하지 않는다) */
const titleOwnerCache = new Map<string, TitleOwner[]>();
/** 덱 밖 이벤트 주인(제목 색인으로 찾음). 세션이 바뀌면 비운다 */
const extraOwners = signal<ExtraOwners>({ supports: [], chara: null });
effect(() => {
  void activeId.value;
  extraOwners.value = { supports: [], chara: null };
});

effect(() => {
  // 덱이 비어도 공통 이벤트 대조표는 만든다. 제목으로 찾은 주인이 있으면 그 파일도 넣는다
  void loadDeckEvents(state.value.deck, extraOwners.value);
});

// 대조 못 한 이벤트 제목 → 제목 색인으로 주인을 찾아 대조표에 더한다(덱을 모르거나 덱 밖 카드)
effect(() => {
  const titles = state.value.unresolved.filter((u) => u.kind === 'event').map((u) => u.text);
  if (!titles.length) return;
  const lookup = titleLookup.value;
  if (!lookup) return void loadTitleLookup();
  const cur = untracked(() => extraOwners.value);
  const deck = state.value.deck;
  const supports = new Set(cur.supports);
  let chara = cur.chara;
  for (const t of titles) {
    let owners = titleOwnerCache.get(t);
    if (!owners) titleOwnerCache.set(t, (owners = lookup(t)));
    for (const o of owners) {
      if (o.kind === 'support' && !deck.supports.includes(o.id)) supports.add(o.id);
      if (o.kind === 'chara' && !deck.trainee && !chara) chara = o.id;
    }
  }
  if (supports.size !== cur.supports.length || chara !== cur.chara)
    extraOwners.value = { supports: [...supports], chara };
});

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistNow();
  }, 1500);
}

/** 이 창이 쓴 기록(id@updatedAt): 저장소 알림이 내 저장인지 바깥(백업 복원 등) 변경인지 가린다 */
const ownWrites = new Set<string>();

/**
 * 저장소가 바깥에서 바뀌었을 때(백업 복원 등, 리뷰 15): 목록을 다시 읽고, 지금 세션이 바뀌었으면 예약된 저장을 취소하고
 * 저장소 값으로 바꾼다(그대로 두면 다음 저장이 복원 결과를 덮었다). 지금 세션이 없어졌으면 닫는다
 */
export async function reloadFromStore(): Promise<void> {
  await loadRecords();
  const id = activeId.value;
  if (!id) return;
  const rec = await sessions()
    .get(id)
    .catch(() => undefined);
  if (rec && ownWrites.has(`${id}@${rec.updatedAt}`)) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  batch(() => {
    if (!rec) {
      activeId.value = null;
      activeLog.value = [];
      return;
    }
    activeCreatedAt = rec.createdAt;
    activeLog.value = compactLog(rec.log);
  });
}

export async function persistNow(): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const id = activeId.value;
  if (!id) return;
  const rec: TrainingSessionRecord = {
    id,
    createdAt: activeCreatedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    log: activeLog.value,
    summary: summarize(state.value),
  };
  ownWrites.add(`${id}@${rec.updatedAt}`);
  try {
    await sessions().put(id, rec);
    records.value = [rec, ...records.value.filter((r) => r.id !== id)];
  } catch (e) {
    log.warn('기록 저장 실패', e instanceof Error ? e.name : 'error');
  }
}

/** 기록 하나 더하기. key를 주지 않으면 사용자 기록(새 key) */
export function append(body: TrainingEntryBody, key?: string): void {
  if (!activeId.value) return;
  const entry = {
    ...body,
    key: key ?? `m:${createId()}`,
    seq: nextSeq(activeLog.value),
    at: Date.now(),
  } as TrainingEntry;
  activeLog.value = compactLog([...activeLog.value, entry]);
  schedulePersist();
}

/** 새 세션(덱을 주면 사용자 지정 덱으로 시작) */
export async function startSession(deck?: Partial<TrainingDeck>): Promise<void> {
  rolledFrom.value = null;
  await persistNow();
  const id = createId('trn');
  batch(() => {
    activeId.value = id;
    activeCreatedAt = new Date().toISOString();
    activeLog.value = [];
  });
  if (deck) append({ kind: 'deck', deck });
  await settings.update((s) => ({ ...s, activeId: id })).catch(() => undefined);
  await persistNow();
}

export async function openSession(id: string): Promise<void> {
  rolledFrom.value = null;
  await persistNow();
  const rec = records.value.find((r) => r.id === id) ?? (await sessions().get(id));
  if (!rec) {
    await settings.update((s) => ({ ...s, activeId: null })).catch(() => undefined);
    return;
  }
  batch(() => {
    activeId.value = rec.id;
    activeCreatedAt = rec.createdAt;
    activeLog.value = compactLog(rec.log);
  });
  await settings.update((s) => ({ ...s, activeId: rec.id })).catch(() => undefined);
}

export async function closeSession(): Promise<void> {
  rolledFrom.value = null;
  await persistNow();
  stopLive();
  batch(() => {
    activeId.value = null;
    activeLog.value = [];
  });
  await settings.update((s) => ({ ...s, activeId: null })).catch(() => undefined);
}

export async function removeSession(id: string): Promise<void> {
  if (activeId.value === id) await closeSession();
  await sessions().delete(id);
  records.value = records.value.filter((r) => r.id !== id);
}

export function endSession(): void {
  append({ kind: 'end' });
  stopLive();
  void persistNow();
}

// ── 사용자 수정 ─────────────────────────────────────────────────────────────

export const editDeck = (deck: Partial<TrainingDeck>) => append({ kind: 'deck', deck });
/** 부모 칸에 인자 평가 개체를 연결·해제(TRN-09: 연결이 있을 때만 흰 인자를 보인다) */
export const linkParent = (slot: 0 | 1, individualId: string | null) =>
  append({ kind: 'link-parent', slot, individualId });
/**
 * 가계도에서 불러온 연결(있는 칸만). 가계도 초안에는 지운 개체 id가 남을 수 있고, 칸 카드를 바꾼 직후면 개체 카드와 다를 수 있다:
 * 인자 평가에 없는 개체, 개체 카드와 부모 칸 카드가 다르면 연결하지 않는다
 */
export const linkParents = (links: readonly (string | null)[]) =>
  links.forEach((id, i) => {
    if (!id || (i !== 0 && i !== 1)) return;
    const ind = factorIndividuals.byId(id);
    const card = state.value.deck.parents[i];
    if (!ind || (ind.cardId && card && ind.cardId !== card)) return;
    linkParent(i, id);
  });
/** 스킬 획득 직접 체크·해제(null = 직접 값 지움) */
export const setAcquired = (skillId: string, acquired: boolean | null) =>
  append({ kind: 'set-acquired', skillId, acquired });
export const rejectEntry = (key: string) => append({ kind: 'reject', target: key });
export const restoreEntry = (key: string) => append({ kind: 'restore', target: key });
export const setHint = (skillId: string, hintLv: number) =>
  append({ kind: 'set-hint', skillId, hintLv });
export const markEvent = (eventId: string, seen: boolean) =>
  append({ kind: 'mark-event', eventId, seen });
export const assignEvent = (target: string, eventId: string | null) =>
  append({ kind: 'assign-event', target, eventId });
export const assignHint = (target: string, skillId: string | null) =>
  append({ kind: 'assign-hint', target, skillId });
export const setTurn = (turn: number, stats: (number | null)[], skillPt?: number | null) =>
  append({ kind: 'set-turn', turn, stats, ...(skillPt !== undefined ? { skillPt } : {}) });

// ── 다른 기능으로 보내기 ────────────────────────────────────────────────────

export const canSendBudget = () => intents.has('skillBudget.importCandidates');
export const canSendFactors = () => intents.has('factors.addIndividual');

/**
 * 힌트 → 스킬 구입장 후보(T13). 지금 스킬 Pt도 함께 보낸다. 보낸 개수.
 * open=false(육성 중): 화면 이동 없이 추천만 갱신(budgetPlan으로 읽음), open=true: 구입장을 연다.
 */
export async function sendToBudget(open: boolean): Promise<number> {
  const hints = hintsForBudget(state.value);
  if (!hints.length || !canSendBudget()) return 0;
  const pt = latestTurn(state.value)?.skillPt;
  await intents.send('skillBudget.importCandidates', {
    hints,
    mode: 'merge',
    open,
    ...(pt != null ? { points: pt } : {}),
  });
  return hints.length;
}

/** 결과 인자 → 인자 평가 개체(T12) */
/** 화면의 인자 카드 색 → 인자 분류 후보(흰색은 분류 후보가 아니라 뺀다, import와 같은 규칙) */
const COLOR_TO_CATEGORY = { blue: 'stat', red: 'aptitude', green: 'unique' } as const;

export async function sendFactors(): Promise<boolean> {
  const factors = state.value.factors
    .filter((f) => f.name && f.stars)
    .map((f) => {
      const category = f.color && f.color !== 'white' ? COLOR_TO_CATEGORY[f.color] : undefined;
      return {
        name: f.name!,
        stars: f.stars!,
        ...(category ? { colorCategory: category } : {}),
        // 일치도 0~100(다수결 충돌이면 낮게)
        confidence: f.conflict ? 50 : 90,
      };
    });
  if (!factors.length || !canSendFactors()) return false;
  await intents.send('factors.addIndividual', { factors, source: 'training' });
  return true;
}

// ── 게임 화면 인식 ──────────────────────────────────────────────────────────

export const live = signal<{ source: FrameSource; pipeline: CapturePipeline; conn: string } | null>(
  null,
);
export const paused = signal(false);
export const ended = signal<'ended' | 'error' | null>(null);
export const screenKind = signal<ScreenKind | null>(null);
export const frames = signal(0);
/** 마지막 프레임 판정 요약(개발용 진단, 숫자·이름만) */
export const lastFrame = signal<FrameDiag | null>(null);
const debugLog = (line: string) => console.info(line);
/** 설정 '개발 중 기능'이면 판정 진단(후보별 탐침)을 켜고 진단 줄을 보인다(가져오기와 같은 형식) */
const diagOn = computed(() => appSettings.value.showPreview);
export const liveDiag = computed<string | null>(() => {
  const last = lastFrame.value;
  if (!diagOn.value || !last) return null;
  const game = (
    live.value?.source as { gameArea?: () => AndroidGameArea | null } | undefined
  )?.gameArea?.();
  return diagText(last, game, isTrainingKind);
});
const isTrainingKind = (k: string) => k.startsWith('training-') || k === 'skill-purchase';
let generation = 0;
/** 새 육성을 감지해 새 세션을 여는 중(그동안 들어온 기록은 그 뒤에) */
let rollover: Promise<void> | null = null;
let newRunHits = 0;
/** 새 육성으로 자동으로 넘어갔을 때 그 전 세션 id([되돌리기]용). 사용자가 다른 세션을 열면 지운다 */
export const rolledFrom = signal<string | null>(null);

/** 자동 새 육성 되돌리기: 이전 세션을 다시 열고 방금 만든 세션은 지운다 */
export async function undoRollover(): Promise<void> {
  const prev = rolledFrom.value;
  const cur = activeId.value;
  rolledFrom.value = null;
  if (!prev) return;
  await openSession(prev);
  if (cur && cur !== prev) await removeSession(cur);
}

/** 소스로 인식을 시작한다(진행 중 세션이 없으면 새로 만든다) */
export async function startLive(source: FrameSource): Promise<void> {
  stopLive();
  const gen = ++generation;
  // 끝낸 세션에는 이어 쓰지 않는다(실기기: '육성 끝내기' 뒤 다시 연결해도 이전 육성 값에 머묾)
  if (!activeId.value || state.value.ended) await startSession();
  await loadBase();
  if (gen !== generation) {
    source.stop();
    return;
  }
  const assetBase = absoluteAssetBase(ASSET_BASE);
  const registry = createRecognizerRegistry();
  registerTrainingRecognizers(registry);
  // 연결마다 인식기 key가 처음부터 다시 시작하므로 접두어로 구분한다
  const conn = `c${Date.now().toString(36)}`;
  const pipeline = createCapturePipeline({
    source,
    analyzer: frameAnalyzerClient(assetBase),
    profiles: loadScreenProfiles(),
    registry,
    ocr: ocrEngine(assetBase),
    recognizer: { factorNames: skillNames.value },
    sampler: { fps: 2 },
    onEvent(e) {
      if (live.value?.source !== source) return;
      if (e.type === 'screen') {
        screenKind.value = e.kind;
        return;
      }
      const x = entryFromRecognition(e);
      if (!x) return;
      // 새 세션을 여는 중이면 그 뒤에 이어 적는다
      if (rollover) {
        void rollover.then(() => append(x.body, `${conn}:${x.key}`));
        return;
      }
      // 새 육성: 턴 되돌아감 + 스탯 합 감소가 연속 HUD NEW_RUN_FRAMES번 맞을 때만 새 세션으로(덱은 비운 채).
      // 그 전까지 의심 HUD는 적지 않는다. 이전 세션은 지우지 않고 남겨 [되돌리기]로 돌아갈 수 있다
      if (x.body.kind === 'hud') {
        if (isNewRun(state.value, x.body)) {
          newRunHits++;
          if (diagOn.value) debugLog(`UmaCapture session new-run? ${newRunHits}/${NEW_RUN_FRAMES}`);
          if (newRunHits < NEW_RUN_FRAMES) return;
          newRunHits = 0;
          const prev = activeId.value;
          if (diagOn.value) debugLog('UmaCapture session new-run');
          rollover = startSession().then(() => {
            rollover = null;
            rolledFrom.value = prev;
            append(x.body, `${conn}:${x.key}`);
          });
          return;
        }
        newRunHits = 0;
      }
      append(x.body, `${conn}:${x.key}`);
      if (diagOn.value) {
        const line = matchDiag(x.body, {
          events: deckEvents.value?.index ?? null,
          skills: skills.value,
        });
        if (line) debugLog(line);
      }
    },
    diagnostics: () => diagOn.value,
    // 안드로이드 소스(T19): 영역 후보(상태 표시줄 아래 안전 영역 등)와 프레임에 찍힌 앱 오버레이(전체 화면 공유:
    // 버블·패널). 가져오기와 같은 연결 — 패널을 연 채 육성해도 패널 아래 탐침을 판정에서 뺀다
    areaCandidates: () =>
      (source as { areaCandidates?: () => readonly NormRect[] }).areaCandidates?.() ?? [],
    occlusions: () => (source as { occlusions?: () => readonly NormRect[] }).occlusions?.() ?? [],
    // 진단을 켰을 때만 숫자·id 로그(안드로이드 디버그 빌드는 logcat "Capacitor/Console": grep UmaCapture)
    debug: () => (diagOn.value ? debugLog : null),
    onFrame(info, stats) {
      frames.value = stats.processed;
      lastFrame.value = toFrameDiag(info);
      // 진단: 가져오기와 같은 frame 줄 + 판정 못 한 화면은 육성 화면 후보별 탐침 색(시작·스킬 화면 보정 근거)
      if (diagOn.value) {
        const game = (source as { gameArea?: () => AndroidGameArea | null }).gameArea?.() ?? null;
        debugLog(frameLogLine(info, stats.lastMs, game));
        if (info.kind === 'other' && info.candidates?.length) {
          const cs = info.candidates.filter((c) => isTrainingKind(c.kind));
          if (cs.length) debugLog(candidatesLogLine(info, cs));
        }
      }
    },
  });
  batch(() => {
    live.value = { source, pipeline, conn };
    paused.value = false;
    ended.value = null;
    frames.value = 0;
    lastFrame.value = null;
    screenKind.value = null;
  });
  source.onEnded?.((reason) => {
    if (live.value?.source !== source) return;
    // 녹화 영상이 끝까지 재생된 것은 정상 종료다
    if (reason === 'error' || (reason === 'ended' && source.kind !== 'video')) ended.value = reason;
    stopLive();
  });
  void pipeline.run().catch((e) => {
    log.warn('인식 중단', e instanceof Error ? e.name : 'error');
    if (live.value?.source === source) ended.value = 'error';
  });
}

export function pauseLive(on: boolean): void {
  const s = live.value;
  if (!s) return;
  if (on) s.pipeline.pause();
  else s.pipeline.resume();
  paused.value = on;
}

export function stopLive(): void {
  generation++;
  const s = live.value;
  if (!s) return;
  s.pipeline.stop();
  batch(() => {
    live.value = null;
    paused.value = false;
    screenKind.value = null;
  });
  void persistNow();
}

// ── 오버레이 창 ─────────────────────────────────────────────────────────────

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

export const snapshot = computed<OverlaySnapshot>(() =>
  overlaySnapshot({
    state: activeId.value ? state.value : null,
    live: live.value ? (paused.value ? 'paused' : 'on') : 'off',
    eventOnScreen: screenKind.value === 'training-event',
    events: deckEvents.value?.index ?? null,
    skills: skills.value,
    profile: activeGoalProfile.value,
    names,
    attribution: deckEvents.value?.attribution ?? null,
    diag: liveDiag.value,
    deck: activeId.value ? deckSlots.value : null,
    gimmicks: activeId.value ? gimmickNow.value : null,
    myEvents: myEventIndex.value,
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

export { EMPTY_DECK };
