/**
 * 육성 도우미 화면 상태(TRN-01~06). 모듈 수준 시그널이라 화면을 오가도 인식이 이어진다.
 *
 * - 세션 = 기록(log). 상태는 언제나 `replay(log, 대조표)`로 다시 만든다(이벤트 소싱, domain/training).
 * - 화면 인식 사건은 기록이 되고(같은 key는 갱신), 사용자 수정도 기록이 된다(거절·지정·표시).
 * - 프레임은 메모리에서만 처리하고 전송하지 않는다. 저장되는 것은 읽은 글자·숫자와, 사용자가 [지금 화면 저장]을 눌렀을
 *   때의 한 장뿐이다(`saveScreen`).
 */
import { batch, computed, effect, signal, untracked } from '@preact/signals';
import { createId, createLogger } from '@uma/core';
import {
  createCapturePipeline,
  createFrameKeeper,
  createRecognizerRegistry,
  diagText,
  loadScreenProfiles,
  menuExitRecognizer,
  registerTrainingRecognizers,
  toFrameDiag,
  trainingCover,
  frameLogLine,
  candidatesLogLine,
  type AndroidGameArea,
  type CapturePipeline,
  type Frame,
  type FrameDiag,
  type FrameKeeper,
  type FrameSource,
  type SnapshotResult,
  type NormRect,
  type PipelineOptions,
  type RecognitionEvent,
  type ScreenKind,
} from '@uma/capture';
import { appSettings } from '@uma/feature-shell/selectors';
import {
  compactLog,
  entryFromRecognition,
  newRunEvidence,
  resumedAsOther,
  settlesRun,
  withMenuRead,
  withoutUnread,
  isAuto,
  isLaterTurn,
  leftoverHud,
  budgetSnapshotOf,
  hintsForBudget,
  learnedForBudget,
  LEARNED_KEY,
  unresolvedRows,
  hudTurn,
  hudWithSkillPt,
  cleanEntries,
  latestRead,
  latestTurn,
  ptSpentIn,
  resolveScenario,
  nextSeq,
  DEBUT_TURN,
  UNKNOWN_TURN,
  replay,
  type MenuGains,
  type PlannedChoice,
  type AptitudeEdits,
  type RaceEntry,
  type TrainingPurpose,
  type TrainingDeck,
  type TrainingEntry,
  type TrainingEntryBody,
  type TrainingState,
  buildMyEventIndex,
  cleanMyEvent,
  draftMyEvent,
  matchEventTitle,
  MY_EVENT_ID,
  myEventsInData,
  type MyEvent,
  type MyEventDraft,
  type MyEventIndex,
} from '@uma/domain/training';
import type { TrainingBudgetSnapshot } from '@uma/schema';
import type { FactorRaisingInput } from '@uma/schema/factors';
import { ASSET_BASE, intents, keyedStore, persisted } from '@uma/runtime';
import { absoluteAssetBase, frameAnalyzerClient } from '@uma/workers/vision';
import { ocrEngine } from '@uma/workers/ocr';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import {
  scenarios,
  deckEvents,
  loadBase,
  loadDeckEvents,
  loadTitleLookup,
  skillNames,
  skills,
  tiers,
  titleLookup,
  type ExtraOwners,
} from './data.ts';
import { readingFrom, startFrameWatch, stopFrameWatch, watchFrame } from './frame-watch.ts';
import { menuTurnQueue } from './menu-turn.ts';
import { m } from './messages.ts';
import { learnedPtWatch, leavesSkills } from './learned-pt.ts';
import { lostTitles, NO_EXTRA, withOwners } from './event-owners.ts';
import { matchDiag, summarize } from './model.ts';
import { NEW_RUN_STILL_MS, newRunWatch, type NewRunWatch } from './new-run.ts';
import {
  clearTrainingMenu,
  leftTrainingMenu,
  menuReads,
  noteSpecial,
  noteTrainingMenu,
  specialGains,
} from './advice/menu-reads.ts';
import type { SpecialGains, TrainingMenuRead } from '@uma/domain/training-advice';
import {
  forgetFaces,
  joinFaces,
  noteFaces,
  noteStart,
  splitFaces,
  wireFaces,
} from './join-faces.ts';
import { otherRunner, skillOwnerWatch } from './skill-owner.ts';
import { clearSpots, onEventScreen, onSpots, watchLeft } from './advice/spots.ts';
import { onScreen, onSkillRead, onSkillRows, keepWatching } from './skill-rows.ts';
import {
  myEventsStore,
  sessionsStore,
  settingsStore,
  type TrainingSettings,
  type TrainingSessionRecord,
} from './store.ts';

const log = createLogger('training');

export const settings = persisted(settingsStore);

// ── 세션 기록 ───────────────────────────────────────────────────────────────

/** 저장된 세션 목록(요약 표시용, 최신순) */
export const records = signal<TrainingSessionRecord[]>([]);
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
  const key = saveEventFor.value;
  const rec = cleanMyEvent({ ...e, id: createId(MY_EVENT_ID), savedAt: now, updatedAt: now });
  await saveMyEvent(rec);
  // 제목을 고쳐 저장했거나 '이 기록이 아님'으로 뺀 이벤트도 방금 저장한 기록으로 맞춘다
  const cur = state.value.current;
  if (key && cur?.key === key) {
    if (cur.myEventId !== rec.id) assignEvent(key, rec.id);
    savedEvent.value = { id: rec.id, turn: latestTurn(state.value)?.turn ?? null };
  }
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
    scenarios: scenarios.value,
    tiers: tiers.value,
  }),
);

/** 이번에 떴을 때 [이 이벤트 저장]으로 저장한 기록과 그 턴 */
const savedEvent = signal<{ id: string; turn: number | null } | null>(null);
/**
 * 지금 이벤트가 방금 저장을 마친 그 이벤트인지(버블의 '!'를 지운다). 저장하러 앱에 다녀오면 같은 화면을 새 기록으로 다시
 * 읽으므로 기록 key가 아니라 맞춘 기록과 턴으로 본다. 다른 이벤트를 만나거나 턴이 바뀌면 잊는다: 나중에 다시 만나면
 * 보통의 내 기록이다
 */
export const currentEventSaved = computed(() => {
  const saved = savedEvent.value;
  return (
    !!saved &&
    state.value.current?.myEventId === saved.id &&
    (latestTurn(state.value)?.turn ?? null) === saved.turn
  );
});
effect(() => {
  if (savedEvent.value && !currentEventSaved.value) savedEvent.value = null;
});

const sessions = () => keyedStore(sessionsStore);

let listing = 0;
/** 목록을 읽는 중인 수 */
let reading = 0;
export async function loadRecords(): Promise<void> {
  const turn = ++listing;
  reading++;
  try {
    const list = await sessions().list();
    // 더 나중에 읽기 시작한 목록이 있으면 그것을 쓴다(늦게 온 옛 목록이 새 기록을 빼지 않게)
    if (turn !== listing) return;
    records.value = list.map((x) => x.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (e) {
    log.warn('기록 읽기 실패', e instanceof Error ? e.name : 'error');
  } finally {
    reading--;
  }
}

/** 앱 시작 때 한 번: 기록 목록·지난번 세션 복원, 덱이 바뀌면 이벤트 대조표 */
export async function initTraining(): Promise<void> {
  void loadBase();
  void loadMyEvents();
  // 백업 복원 등으로 바뀌면 다시 읽는다
  myStore().subscribe(() => void loadMyEvents());
  sessions().subscribe(() => (saving.running ? saving.heard++ : void reloadFromStore()));
  await loadRecords();
  if (!settings.loaded.value) await settings.reload();
  nextDeck ??= settings.value.value.nextDeck ?? null;
  const id = settings.value.value.activeId;
  if (id && !activeId.value) await openSession(id);
}

/** 덱 밖 이벤트 주인(제목 색인으로 찾음). 세션이 바뀌면 비운다 */
const extraOwners = signal<ExtraOwners>(NO_EXTRA);
effect(() => {
  void activeId.value;
  extraOwners.value = NO_EXTRA;
});

effect(() => {
  // 덱이 비어도 공통 이벤트 대조표는 만든다. 제목으로 찾은 주인이 있으면 그 파일도 넣는다
  void loadDeckEvents(state.value.deck, extraOwners.value);
});

// 대조 못 한 이벤트 제목 → 제목 색인으로 주인을 찾아 대조표에 더한다(덱을 모르거나 덱 밖 카드)
effect(() => {
  if (!lostTitles(state.value).length) return;
  const lookup = titleLookup.value;
  if (!lookup) return void loadTitleLookup();
  extraOwners.value = withOwners(
    state.value,
    lookup,
    untracked(() => extraOwners.value),
  );
});

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistNow();
  }, 1500);
}

/** 이 창이 쓰거나 연 기록(id@updatedAt): 저장소 알림이 내 저장인지 바깥(백업 복원 등) 변경인지 가린다 */
const ownWrites = new Set<string>();
/**
 * 저장소에 있는 것을 확인한 세션(저장이 끝났거나 저장소에서 읽음). 여기 없는 id는 저장소에서 못 찾아도 지워진 것이
 * 아니라 아직 저장 전이다: 지워진 것으로 보고 닫으면 새 육성의 기록이 하나도 남지 않는다(D99)
 */
const stored = new Set<string>();
const known = (rec: TrainingSessionRecord) => {
  stored.add(rec.id);
  ownWrites.add(`${rec.id}@${rec.updatedAt}`);
};

/** 세션을 바꾸자고 한 횟수. 여는 데 시간이 걸리므로, 그사이 더 나중 요청이 있으면 앞의 열기는 그만둔다 */
let switches = 0;
/** 사용자가 열거나 닫자고 해서 바꾸는 중인 것(`switches`). 그동안 새 육성으로 자동으로 넘어가지 않는다(D242) */
let asked: number | null = null;

/** 지금 세션을 바꾼다. 저장을 미뤄 둔 것이 있으면 이전 세션에 먼저 적는다(그때의 값으로 바로 쓰기 시작한다) */
function switchTo(id: string | null, createdAt = '', entries: TrainingEntry[] = []): void {
  if (persistTimer) void persistNow();
  dropAfterEnd();
  left = { id: activeId.value, log: activeLog.value };
  batch(() => {
    activeId.value = id;
    activeCreatedAt = createdAt;
    activeLog.value = entries;
    if (id) restoreSpent(id);
  });
}

/**
 * 저장소가 바깥에서 바뀌었을 때(백업 복원 등, 리뷰 15): 목록을 다시 읽고, 지금 세션이 바뀌었으면 예약된 저장을 취소하고
 * 저장소 값으로 바꾼다(그대로 두면 다음 저장이 복원 결과를 덮었다). 지금 세션이 없어졌으면 닫는다
 */
export async function reloadFromStore(): Promise<void> {
  await loadRecords();
  const id = activeId.value;
  if (!id) return;
  // 읽기 전에 본다: 읽는 사이에 첫 저장이 끝나면, 저장 전에 읽은 '없음'이 지워진 것처럼 보인다
  const saved = stored.has(id);
  let rec: TrainingSessionRecord | undefined;
  try {
    rec = await sessions().get(id);
  } catch {
    return; // 읽지 못한 것은 지워진 것이 아니다
  }
  // 읽는 사이에 다른 세션으로 바꿨으면 이 결과는 지금 세션의 것이 아니다
  if (activeId.value !== id) return;
  if (rec ? ownWrites.has(`${id}@${rec.updatedAt}`) : !saved) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (rec) {
    known(rec);
    resumed = null;
    switchTo(id, rec.createdAt, compactLog(rec.log));
    return;
  }
  // 바깥에서 지워짐: 연결도 끊는다. 남겨 두면 적을 곳이 없고 [게임 화면 연결]도 눌리지 않는다(D103).
  // 세션을 먼저 비운다: 거꾸로 하면 끊을 때의 저장이 지운 기록을 되살린다
  switchTo(null);
  stopLive();
}

/**
 * 하고 있는 내 저장(D425). 저장 하나는 끝나기 전에 알림을 한 번 낸다. 그동안 온 알림은 세어 두었다가, 모두 끝났을 때 성공한 저장보다
 * 많으면 그사이 바깥(백업 복원 등)에서도 바뀐 것이라 다시 읽는다
 */
const saving = { running: 0, done: 0, heard: 0 };
async function putOwn(rec: TrainingSessionRecord): Promise<void> {
  saving.running++;
  try {
    await sessions().put(rec.id, rec);
    saving.done++;
    // 읽는 중인 목록에는 이 저장이 없을 수 있다: 다시 읽는다
    if (reading) void loadRecords();
  } finally {
    if (--saving.running === 0) {
      const outside = saving.heard > saving.done;
      saving.heard = saving.done = 0;
      if (outside) void reloadFromStore();
    }
  }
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
    await putOwn(rec);
    stored.add(id);
    records.value = [rec, ...records.value.filter((r) => r.id !== id)];
  } catch (e) {
    log.warn('기록 저장 실패', e instanceof Error ? e.name : 'error');
  }
}

/** 스킬을 배운 뒤 스킬 Pt를 아직 다시 읽지 못한 기록과, 배우기 전의 값 */
const spent = signal<ReadonlyMap<string, number | null>>(new Map());
/** 지금 스킬 Pt는 배우기 전의 값이다(D483). 얼마가 들었는지로 셈하지 않는다 */
export const ptSpent = computed(() => !!activeId.value && spent.value.has(activeId.value));
/** 연 기록에서 다시 안다: 앱을 다시 켜면 위의 표시가 사라져, 배우기 전의 값이 지금 값으로 보였다(B19) */
function restoreSpent(id: string): void {
  const latest = latestTurn(state.value);
  const next = new Map(spent.value);
  if (ptSpentIn(activeLog.value, latest)) next.set(id, latest?.skillPt ?? null);
  else next.delete(id);
  spent.value = next;
}
/** 기록을 더한 뒤에 본다. 배우면 Pt가 반드시 줄므로, 상태의 값이 달라졌으면(읽었거나 고쳤음) 지금 값이다 */
function notePt(id: string, body: TrainingEntryBody, key?: string): void {
  const now = latestTurn(state.value)?.skillPt ?? null;
  const next = new Map(spent.value);
  if (body.kind === 'skill-seen' && body.acquired && key && LEARNED_KEY.test(key)) {
    if (!next.has(id)) next.set(id, now);
  } else if (next.has(id)) {
    const was = next.get(id);
    // 화면에 그 값이 그대로 있으면 배운 것을 잘못 안 것이다. agree 0 = 가려져 앞의 값을 그대로 낸 것
    const same = body.kind === 'hud' && body.skillPt === was && !!body.agree?.skillPt;
    if (now === was && !same) return;
    next.delete(id);
  } else return;
  spent.value = next;
}

/** 기록 하나 더하기. key를 주지 않으면 사용자 기록(새 key) */
/** at = 읽은 시각(기본은 지금). 상태 계산이 시각의 차이를 보므로 늦게 적을 때는 읽은 때를 넘긴다 */
export function append(body: TrainingEntryBody, key?: string, at = Date.now()): void {
  if (!activeId.value) return;
  const entry = {
    // 인식기는 육성이 바뀐 것을 모른다: 이 기록에서 읽은 적 없는 칸에 앞 육성의 값이 들어가지 않게 한다(D126, D152)
    ...(body.kind === 'hud' ? withoutUnread(body, activeLog.value) : body),
    key: key ?? `m:${createId()}`,
    seq: nextSeq(activeLog.value),
    at,
  } as TrainingEntry;
  keepAgain(entry, body);
  activeLog.value = compactLog([...activeLog.value, entry]);
  notePt(activeId.value, body, key);
  schedulePersist();
}

/** 눌러 본 훈련의 상승량을 그 턴에 적는다: 추정 행동에 쓴다(D169). 턴마다 기록 하나를 고쳐 쓴다 */
export function recordMenu(
  read: MenuGains & Pick<TrainingMenuRead, 'partners'>,
  turn: number | null,
): void {
  if (turn === null || turn === UNKNOWN_TURN) return;
  const late = resumedHere()?.menus;
  if (late) late[turn] = withMenuRead(late[turn] ?? [], read) ?? late[turn]!;
  const reads = withMenuRead(state.value.menus[turn] ?? [], read);
  if (reads) append({ kind: 'menu', turn, reads }, `menu:${turn}`);
}
const noteMenu = (menu: TrainingMenuRead, turn: number | null) => {
  noteTrainingMenu(menu, turn);
  recordMenu(menu, turn);
};

type NextDeck = NonNullable<TrainingSettings['nextDeck']>;
/** 시작 화면의 덱을 들고 있는 시간. 앱을 다시 켜도 남지만, 오래된 덱을 다른 육성에 넣지 않는다 */
const NEXT_DECK_MS = 24 * 3600_000;
/**
 * 턴이 있는 기록을 연 채 본 육성 시작 화면의 덱(D132). 그 기록의 덱이 아니므로 적지 않고 들고 있다가 새 기록을 열 때 적는다.
 * 시작을 취소하고 하던 육성이 이어지면 버린다
 */
let nextDeck: NextDeck | null = null;
function holdDeck(next: NextDeck | null): void {
  if (!next && !nextDeck) return;
  nextDeck = next;
  void settings.update((s) => ({ ...s, nextDeck: next })).catch(() => undefined);
}

/** 지금 기록을 연 채 시작 화면을 봤고, 하던 육성으로 돌아온 것이 아직 확인되지 않음 */
const startSeen = (): boolean => !!nextDeck?.from && nextDeck.from === activeId.value;

/** 새 기록으로 옮긴 것([되돌리기]가 제자리로 돌린다) */
let movedOut: { from: string; entries: TrainingEntry[] } | null = null;
/**
 * 시작 화면을 본 뒤 첫 메인 화면까지 읽은 이벤트·힌트와 그것을 고친 기록을 지금 기록에서 꺼낸다. 어느 육성의 것인지는 메인
 * 화면을 봐야 알아서, 그때까지는 지금 기록에 적어 보여 준다. 턴(HUD)과 그 턴의 훈련은 이미 갈라져 있어 옮기지 않는다
 */
function takeEarly(): TrainingEntry[] {
  const { from, after } = nextDeck ?? {};
  if (!from || from !== activeId.value || after === undefined) return [];
  const late = activeLog.value.filter((e) => e.seq > after);
  const mine = late.filter((e) => isAuto(e) && e.kind !== 'hud' && e.kind !== 'menu');
  const keys = new Set(mine.map((e) => e.key));
  const entries = late.filter((e) => keys.has(e.key) || ('target' in e && keys.has(e.target)));
  if (!entries.length) return [];
  activeLog.value = activeLog.value.filter((e) => !entries.includes(e));
  movedOut = { from, entries };
  return entries;
}

/**
 * 새 세션(덱을 주면 사용자 지정 덱으로 시작). 들고 있던 시작 화면의 덱으로 빈 칸을 채운다.
 * 여는 사이에 다른 세션을 열거나 닫으면 그만둔다(D242): 새 기록에 이어 적을 것은 `opened`에 넣는다.
 * 돌려주는 것: 새 세션이 열려 있는지
 */
export async function startSession(
  deck?: Partial<TrainingDeck>,
  opened?: () => void,
  /** 앞 기록에서 꺼내 새 기록으로 옮길 것 */
  carry?: () => TrainingEntry[],
): Promise<boolean> {
  const turn = ++switches;
  leftover = null;
  rolledFrom.value = null;
  seenAfterEnd = null;
  movedOut = null;
  await persistNow();
  if (turn !== switches) return false;
  const fresh = nextDeck && Date.now() - nextDeck.at < NEXT_DECK_MS ? nextDeck : null;
  const early = [...(carry?.() ?? []), ...(fresh ? takeEarly() : [])];
  // 옮긴 것을 뺀 앞 기록은 `switchTo`가 저장한다
  if (early.length) schedulePersist();
  const id = createId('trn');
  switchTo(id, new Date().toISOString());
  if (deck) append({ kind: 'deck', deck });
  if (fresh) append({ kind: 'deck-seen', deck: fresh.deck as Partial<TrainingDeck> }, fresh.key);
  for (const e of early)
    activeLog.value = [...activeLog.value, { ...e, seq: nextSeq(activeLog.value) }];
  opened?.();
  holdDeck(null);
  await settings.update((s) => ({ ...s, activeId: id })).catch(() => undefined);
  await persistNow();
  return activeId.value === id;
}

/** opening = 기록을 찾아 바꾸기 바로 전에 할 것 */
export async function openSession(id: string, opening?: () => unknown): Promise<void> {
  const turn = (asked = ++switches);
  leftover = null;
  rolledFrom.value = null;
  await persistNow();
  // 목록은 늦을 수 있어 저장소 값을 먼저 본다(옛 값으로 열면 다음 저장이 마지막 기록을 덮는다)
  const listed = () => records.value.find((r) => r.id === id);
  const rec =
    (await sessions()
      .get(id)
      .catch(() => undefined)) ?? listed();
  if (turn !== switches) return; // 여는 사이에 다른 세션을 열거나 시작하거나 닫았다
  asked = null;
  if (!rec) {
    await settings.update((s) => ({ ...s, activeId: activeId.value })).catch(() => undefined);
    return;
  }
  known(rec);
  opening?.();
  switchTo(rec.id, rec.createdAt, compactLog(rec.log));
  await settings.update((s) => ({ ...s, activeId: rec.id })).catch(() => undefined);
}

export async function closeSession(): Promise<void> {
  const turn = (asked = ++switches);
  rolledFrom.value = null;
  await persistNow();
  if (turn !== switches) return; // 닫는 사이에 다른 세션을 열거나 시작했다(D242)
  asked = null;
  stopLive();
  switchTo(null);
  await settings.update((s) => ({ ...s, activeId: null })).catch(() => undefined);
}

export async function removeSession(id: string): Promise<void> {
  if (activeId.value === id) await closeSession();
  await sessions().delete(id);
  forgetFaces(id);
  records.value = records.value.filter((r) => r.id !== id);
}

/** 끝낸 육성으로 적는다. 화면 공유는 남겨 다음 육성을 기다린다(D87) */
export function endSession(): void {
  append({ kind: 'end' });
  void persistNow();
}

/**
 * 끝낸 육성을 이어서 한다(D340). 이 기록만 바꾼다. 끝낸 동안 읽은 것은 적지 않았는데 인식기는 같은 값을 다시 보내지 않으므로
 * 여기서 적는다. 그사이 새 육성을 읽었으면 이 기록의 것이 아니라 버린다
 */
export function reopenSession(): void {
  if (!activeId.value || !state.value.ended) return;
  const held = readAfterEnd;
  const menus = menusAfterEnd;
  dropAfterEnd();
  seenAfterEnd = null;
  const other = held.some((x) => isHud(x) && newRunEvidence(state.value, x.body, false) === 'yes');
  batch(() => {
    append({ kind: 'reopen' });
    if (other) return;
    for (const x of held)
      // 새 육성인지 아리송한 턴은 적지 않는다. 다음에 읽으면 평소처럼 가린다
      if (!isHud(x) || newRunEvidence(state.value, x.body, false) === 'no')
        append(x.body, x.key, x.at);
  });
  const turn = latestTurn(state.value)?.turn ?? null;
  if (!other) for (const x of menus) if (x.turn !== null && x.turn === turn) noteMenu(x.menu, turn);
  void persistNow();
}

/** [새 육성 시작]으로 여는 중 */
export const startingNext = signal(false);
let nextRun: Promise<void> | null = null;
/** 끝낸 뒤 기다리지 않고 바로 새 육성을 시작한다. 거듭 눌러도 한 번만 연다(D447) */
export function startNextRun(): Promise<void> {
  startingNext.value = true;
  return (nextRun ??= openNextRun().finally(() => {
    nextRun = null;
    startingNext.value = false;
  }));
}
/** 그사이 새 육성의 턴을 읽었으면 그것부터 적는다 */
async function openNextRun(): Promise<void> {
  // 새 육성을 알아보고 이미 여는 중이다. 또 열면 거기에 적을 첫 턴을 잃는다(D242)
  if (rollover) return void (await rollover);
  const hud = seenAfterEnd;
  const finished = state.value;
  const going = startSession(undefined, () => {
    if (hud) append(hud.body, hud.key);
  });
  leftover = finished;
  await going;
}

// ── 사용자 수정 ─────────────────────────────────────────────────────────────

export const guessScenario = (scenario: string) => append({ kind: 'scenario-guess', scenario });
export const editDeck = (deck: Partial<TrainingDeck>, at?: number) =>
  append({ kind: 'deck', deck }, undefined, at);
/** 부모 칸에 인자 평가 개체를 연결·해제(TRN-09: 연결이 있을 때만 흰 인자를 보인다) */
export const linkParent = (slot: 0 | 1, individualId: string | null) =>
  append({ kind: 'link-parent', slot, individualId });
/** 가계도의 연결을 이 부모 칸에 쓸 수 있는지: 지운 개체이거나 개체의 카드가 그 칸의 카드와 다르면 아니다 */
export function canLinkPlanned(id: string, card: string | null | undefined): boolean {
  const ind = factorIndividuals.byId(id);
  return !!ind && !(ind.cardId && card && ind.cardId !== card);
}
/**
 * 부모 칸의 카드를 before에서 after로 바꿔도 연결한 개체를 그대로 둘지(D411). 개체의 카드가 새 카드와 다른 것이 확실할 때만 아니다:
 * 인자 평가를 아직 못 불러왔거나 카드를 모르면 그대로 둔다. 카드를 바꾸지 않았으면 다른 카드의 개체라도 사용자가 직접 연결한 것이다
 */
export function keepsLink(id: string, before: string | null, after: string | null): boolean {
  const card = factorIndividuals.byId(id)?.cardId;
  return before === after || !card || !after || card === after;
}
/** [덱 고치기]의 덱을 적고, 카드를 바꾼 부모 칸의 맞지 않는 연결을 푼다 */
export function reviseDeck(deck: Partial<TrainingDeck>): void {
  const before = state.value.deck.parents;
  batch(() => {
    editDeck(deck);
    const { deck: now, parentLinks } = state.value;
    for (const i of [0, 1] as const) {
      const id = parentLinks[i];
      if (id && !keepsLink(id, before[i] ?? null, now.parents[i] ?? null)) linkParent(i, null);
    }
  });
}
/**
 * 가계도에서 불러온 연결(있는 칸만). 가계도 초안에는 지운 개체 id가 남을 수 있고, 칸 카드를 바꾼 직후면 개체 카드와 다를 수 있다:
 * 인자 평가에 없는 개체, 개체 카드와 부모 칸 카드가 다르면 연결하지 않는다
 */
export const linkParents = (links: readonly (string | null)[]) =>
  links.forEach((id, i) => {
    if (!id || (i !== 0 && i !== 1)) return;
    if (canLinkPlanned(id, state.value.deck.parents[i])) linkParent(i, id);
  });
/** 덱에서 불러온 이벤트 선택지(TRN-11). null이면 그대로 둔다 */
export const setPlannedChoices = (choices: readonly PlannedChoice[] | null, at?: number) => {
  if (choices) append({ kind: 'plan-choices', choices }, undefined, at);
};
/** 출주표를 통째로 바꾼다(빈 목록 = 비움) */
export const setRaceEntries = (entries: readonly RaceEntry[]) =>
  append({ kind: 'race-entries', entries: cleanEntries(entries) });
/** 고친 적성을 통째로 바꾼다 */
export const setAptitudes = (trainee: string | null, aptitudes: AptitudeEdits) =>
  append({ kind: 'aptitudes', trainee, aptitudes });
/** 육성 목적(null = 정하지 않음: 덱으로 짐작한다) */
export const setPurpose = (purpose: TrainingPurpose | null, fromDeck = false, at?: number) =>
  append({ kind: 'set-purpose', purpose, ...(fromDeck && { fromDeck }) }, undefined, at);
/** 사용자가 직접 고른 목적이 있는지(덱을 불러오며 함께 정한 것은 아니다) */
export const purposeDecided = (): boolean => {
  const last = activeLog.value.findLast((e) => e.kind === 'set-purpose');
  return !!last?.purpose && !last.fromDeck;
};
/** 스킬 획득 직접 체크·해제(null = 직접 값 지움) */
export const setAcquired = (skillId: string, acquired: boolean | null) =>
  append({ kind: 'set-acquired', skillId, acquired });
/** '확인 필요' 한 줄에 묶인 기록 모두(D180). 묶이지 않은 기록이면 그것만 */
const withGroup = (key: string): string[] =>
  unresolvedRows(state.value.unresolved).find((r) => r.keys.includes(key))?.keys ?? [key];
export const rejectEntry = (key: string) =>
  batch(() => {
    for (const target of withGroup(key)) append({ kind: 'reject', target });
  });
export const setHint = (skillId: string, hintLv: number) =>
  append({ kind: 'set-hint', skillId, hintLv });
export const markEvent = (eventId: string, seen: boolean) =>
  append({ kind: 'mark-event', eventId, seen });
export const assignEvent = (key: string, eventId: string | null) =>
  batch(() => {
    for (const target of withGroup(key)) append({ kind: 'assign-event', target, eventId });
  });
export const assignHint = (target: string, skillId: string | null) =>
  batch(() => {
    for (const x of withGroup(target)) append({ kind: 'assign-hint', target: x, skillId });
  });
export const setTurn = (turn: number, stats: (number | null)[], skillPt?: number | null) =>
  append({ kind: 'set-turn', turn, stats, ...(skillPt !== undefined ? { skillPt } : {}) });

// ── 다른 기능으로 보내기 ────────────────────────────────────────────────────

/** 연 기록이 바뀐 횟수. A → B → A로 돌아와도 커진다 */
let budgetGeneration = 0;
effect(() => {
  void activeId.value;
  budgetGeneration++;
});
const budgetValues = computed(() =>
  budgetSnapshotOf({
    state: activeId.value ? state.value : null,
    log: activeLog.value,
    skills: skills.value,
    tiers: tiers.value,
    ptSpent: ptSpent.value,
  }),
);
let budgetRevision = 0;
let lastBudget = '';
/** 구입장이 읽을 지금 값과 그 번호(B19). 내용이 바뀌었으면 번호가 커진다 */
export function budgetSnapshotNow(): TrainingBudgetSnapshot {
  const now = budgetValues.value;
  // 앱을 켠 직후: 이어서 할 기록을 아직 여는 중이면 없는 것이 아니다
  const opening = !activeId.value && !!settings.value.value.activeId;
  const content = {
    activeId: activeId.value,
    ...now,
    ...(opening ? { ptState: 'pending' as const } : {}),
  };
  const key = JSON.stringify(content);
  if (key !== lastBudget) {
    lastBudget = key;
    budgetRevision++;
  }
  return { version: 1, generation: budgetGeneration, revision: budgetRevision, ...content };
}

export const canSendBudget = () => intents.has('skillBudget.importCandidates');

/**
 * 힌트 → 스킬 구입장 후보(T13). 지금 스킬 Pt도 함께 보낸다. 힌트와 Pt가 없어도 보낸다: 구입장이 이 육성의 계획으로 바꾼다(B19). 보낸 개수.
 * open=false(육성 중): 화면 이동 없이 추천만 갱신(budgetPlan으로 읽음), open=true: 구입장을 연다.
 */
export async function sendToBudget(open: boolean): Promise<number> {
  const { activeId: id, generation, revision } = budgetSnapshotNow();
  if (!id || !canSendBudget()) return 0;
  const hints = hintsForBudget(state.value, tiers.value);
  const owned = learnedForBudget(state.value, tiers.value);
  // 스킬을 배운 뒤 다시 읽지 못했으면 지금 Pt를 모른다(D483)
  const pt = ptSpent.value ? null : latestRead(state.value)?.skillPt;
  await intents.send('skillBudget.importCandidates', {
    hints,
    // 앞서 보낸 뒤에 배운 스킬이 구입장에 남지 않게 한다(D180)
    ...(owned.length ? { owned } : {}),
    mode: 'merge',
    open,
    ...(pt != null ? { points: pt } : {}),
    // 받는 쪽이 그사이 육성이나 내용이 바뀐 것을 가려 버린다
    from: { activeId: id, generation, revision },
  });
  return hints.length;
}

export const canLinkRaising = () => intents.has('factors.linkRaising');

export const linkRaising = (individualId: string, raising: FactorRaisingInput) =>
  intents.send('factors.linkRaising', { individualId, raising });

// ── 게임 화면 인식 ──────────────────────────────────────────────────────────

/**
 * 읽고 있는 프레임. 멈춰도 읽던 것은 끝까지 읽어 사건이 늦게 온다(`pipeline.ts`). 그것은 멈추기 전의 화면이므로, 이어도 그
 * 프레임이 끝난 뒤에 새 연결로 친다. 인식기는 같은 값을 다시 보내지 않아, 버리지 않고 앞 연결의 것으로 적는다
 */
interface FrameInFlight {
  frame: Frame | null;
  /** 이었지만 멈추기 전의 프레임을 아직 읽고 있다 */
  resuming: boolean;
  /** 그 프레임을 적을 기록: 멈춘 때의 것과 거기서 저절로 넘어간 것. 사용자가 그 뒤에 다른 기록을 열었으면 거기에는 적지 않는다 */
  from: Set<string | null> | null;
}
export const live = signal<{
  source: FrameSource;
  pipeline: CapturePipeline;
  conn: string;
  keeper: FrameKeeper;
  inFlight: FrameInFlight;
} | null>(null);
export const paused = signal(false);
export const ended = signal<'ended' | 'error' | null>(null);
export const screenKind = signal<ScreenKind | null>(null);
export const frames = signal(0);
/** 마지막 프레임 판정 요약(개발용 진단, 숫자·이름만) */
const lastFrame = signal<FrameDiag | null>(null);
/** 진단 로그 한 줄. `UmaCapture `로 시작하고 숫자와 id만 적는다(안드로이드는 그런 줄만 남긴다) */
export const debugLog = (line: string) => console.info(line);
/** 설정 '인식 진단'이면 판정 진단(후보별 탐침)을 켜고 진단 줄을 보인다(가져오기와 같은 형식) */
export const diagOn = computed(() => appSettings.value.showPreview);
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
let rollover: Promise<boolean> | null = null;
/** 여는 중에는 지금 기록에 스스로 적지 않는다: 곧 앞 기록이 된다 */
const rolling = signal(false);
export const switching = (): boolean => rolling.value;
/** 지금 연결의 새 육성 판정([되돌리기]가 알린다) */
let newRun: NewRunWatch<HudEntry> | null = null;
/** 육성을 끝낸 뒤 마지막으로 읽은 HUD. 새 육성으로 보일 때만(끝낸 육성의 남은 화면은 담지 않는다, D101) */
let seenAfterEnd: HudEntry | null = null;
/** 지금 연 기록을 끝낸 뒤에 읽은 것. [이어서 하기]를 누르면 적는다 */
let readAfterEnd: { key: string; body: TrainingEntryBody; at: number }[] = [];
/** 그동안 눌러 본 훈련과 그때 화면의 턴 */
let menusAfterEnd: { menu: MenuRead; turn: number | null }[] = [];
const READ_AFTER_END_MAX = 200;
/**
 * [새 육성 시작]으로 막 끝낸 육성. 새 기록에 턴이 생기기 전까지, 아직 떠 있는 끝낸 육성의 화면(스킬을 사서 Pt만 바뀜)을
 * 새 기록에 적지 않으려고 견준다(D104, D359). 다른 세션을 열거나 시작하면 비운다
 */
let leftover: TrainingState | null = null;
/**
 * 다시 연결한(멈췄다 이은) 때의 기록(TRN-18). 그 뒤에 다른 육성인 것을 알면 그때부터 읽은 것을 새 기록으로 옮긴다.
 * checked = 같은 육성인지 스탯으로 견주었다
 */
let resumed: {
  session: string;
  log: readonly TrainingEntry[];
  checked: boolean;
  links: string[];
  /** 그 뒤에 눌러 본 훈련(턴마다). 기록은 턴마다 하나라 앞에서 읽은 것과 합쳐지고, 합친 것은 다시 가를 수 없다 */
  menus: Record<number, readonly MenuGains[]>;
  /** 그 뒤에 앞 기록과 같은 화면(key)에서 읽은 것. 멈췄다 이으면 인식기의 key가 이어져 이것도 앞의 것과 합쳐진다 */
  again: readonly TrainingEntry[];
  /** 그 뒤에 스킬을 사고 육성 화면(key)에 고쳐 적은 스킬 Pt */
  learned: Map<string, number>;
} | null = null;
/** 얼굴을 본 연결. 멈췄다 이으면 다른 연결로 친다: 그사이 다른 육성으로 바뀌었을 수 있다 */
let faceConn = '';
let links = 0;
/** 연결하거나 이었다: 여기서부터 다른 육성일 수 있다 */
function newLink(conn: string): void {
  markResumed();
  faceConn = `${conn}~${++links}`;
  resumedHere()?.links.push(faceConn);
  // 멈춘 사이 화면이 바뀔 수 있다: 옛 줄 자리는 버리고 새로 받는다
  batch(() => {
    onScreen(null);
    clearSpots();
  });
}
/** 새 육성의 기록을 여는 사이에 이었다. 연 뒤에 새 연결을 시작하고, 그동안 읽은 것은 그다음에 차례로 본다(`afterRollover`) */
let relinking = false;
/** 마지막으로 연결한 것. 끝난 뒤에도 남는다 */
let lastConn = '';
/** 지금까지 연결한 수. 같은 밀리초에 다시 연결해도 이름이 겹치지 않게 한다 */
let conns = 0;
function startLink(conn: string, again: boolean): void {
  startFrameWatch(again);
  if (!rollover) return newLink(conn);
  relinking = true;
  void rollover.then(() => {
    relinking = false;
    // 새 소스로 바꿨다
    if (conn !== lastConn) return;
    // 그사이 또 멈췄으면 프레임은 다시 이을 때부터 지켜본다. 끝났으면 이미 읽은 것만 견준다
    if (paused.value || !live.value) newLink(conn);
    else startLink(conn, again);
  });
}
const resumedHere = () => (resumed?.session === activeId.value ? resumed : null);
function markResumed(): void {
  // 아직 견주지 못했으면 처음 다시 연결한 때부터 본다
  if (resumedHere()?.checked === false) return;
  const s = state.value;
  resumed =
    activeId.value && s.turns.length && !s.ended
      ? {
          session: activeId.value,
          log: activeLog.value,
          checked: false,
          links: [],
          menus: {},
          again: [],
          learned: new Map(),
        }
      : null;
}
/** 다시 연결하기 전과 같은 화면의 것이면 합치기 전의 것도 들고 있는다. 훈련은 `recordMenu`가 따로 한다 */
function keepAgain(entry: TrainingEntry, body: TrainingEntryBody): void {
  const from = resumedHere();
  if (!from || body.kind === 'menu' || !from.log.some((e) => e.key === entry.key)) return;
  // 산 뒤의 값은 합친 기록을 고친 것이다(`withLearnedSince`)
  if (body.kind === 'hud' && body.learnedPt) return;
  const read = {
    ...entry,
    ...(body.kind === 'hud' ? withoutUnread(body, from.again) : body),
    seq: nextSeq(from.again),
  } as TrainingEntry;
  from.again = compactLog([...from.again, read]);
}
/** 다시 연결한 뒤에 읽은 육성 화면(read)에, 그 뒤에 스킬을 사고 적은 스킬 Pt를 더한다. now = 합쳐진 지금 기록 */
function withLearnedSince(
  from: NonNullable<typeof resumed>,
  read: TrainingEntry,
  now: TrainingEntry,
): TrainingEntry {
  const pt = from.learned.get(now.key);
  // 그 뒤에 육성 화면에서 새로 읽었으면 그것이 지금 값이다
  if (pt === undefined || now.kind !== 'hud' || !now.learnedPt) return read;
  return { ...read, ...hudWithSkillPt([read], pt)?.body } as TrainingEntry;
}
/** 다시 연결한 뒤에 적은 것: 앞 기록에 둘 것(stay)과 지금 하는 육성의 것(mine) */
function sinceResumed(from: NonNullable<typeof resumed>, log = activeLog.value) {
  const id = (e: TrainingEntry) => `${e.seq}|${e.key}`;
  const before = new Set(from.log.map(id));
  const last = replay(from.log, {}).turns.at(-1)?.turn ?? 0;
  /** 그 뒤에 읽은 육성 화면. 여기서 읽은 적 없는 칸의 가려진 값은 앞 육성의 것이라 비운다 */
  const huds: TrainingEntry[] = [];
  const own = (e: TrainingEntry): TrainingEntry => {
    if (e.kind !== 'hud') return e;
    const mine = { ...e, ...withoutUnread(e, huds) };
    huds.push(mine);
    return mine;
  };
  const late = log.flatMap((e) => {
    if (!before.has(id(e))) return [own(e)];
    // 앞의 것에 더해진 기록이면 그 뒤에 읽은 것만 고른다
    if (e.kind === 'menu') {
      const reads = from.menus[e.turn];
      return reads ? [{ ...e, reads }] : [];
    }
    const read = from.again.find((x) => x.key === e.key);
    return read ? [own({ ...withLearnedSince(from, read, e), seq: e.seq })] : [];
  });
  // 앞 기록을 끝냈거나 그 기록의 턴을 고친 것은 앞 기록의 것이다
  const keys = new Set(from.log.map((e) => e.key));
  const stays = (e: TrainingEntry) =>
    e.kind === 'end' ||
    e.kind === 'reopen' ||
    (e.kind === 'set-turn' && e.turn <= last) ||
    ('target' in e && keys.has(e.target));
  return { stay: late.filter(stays), mine: late.filter((e) => !stays(e)) };
}
/** 견줄 앞 기록의 상태. 다시 연결한 뒤에 고친 턴도 넣는다 */
const resumedState = (from: NonNullable<typeof resumed>) =>
  replay([...from.log, ...sinceResumed(from).stay], {});
/** 얼굴을 모으고 익힌다(TRN-18) */
export const wireRunFaces = (): (() => void) =>
  wireFaces({
    id: () => activeId.value,
    log: () => activeLog.value,
    state: () => state.value,
  });
/** 다시 연결한 뒤에 하는 육성의 것을 지금 기록에서 꺼낸다 */
function takeResumed(): TrainingEntry[] {
  const from = resumedHere();
  if (!from) return [];
  const { stay, mine } = sinceResumed(from);
  activeLog.value = [...from.log, ...stay];
  schedulePersist();
  // 턴을 읽기 전의 훈련은 앞 기록의 턴에 적혔다. 메뉴의 것(`menus`)으로 다시 적는다
  const turnRead = mine.some((e) => e.kind === 'hud');
  return mine.filter((e) => turnRead || e.kind !== 'menu');
}
let moveResumed: (() => void) | null = null;
/** 이어 적은 뒤에 다른 육성인 근거가 나왔다: 다시 연결한 때부터의 것을 새 기록으로 옮긴다 */
export const splitResumed = (): void => moveResumed?.();
/** 다시 연결한 때의 기록과 그 뒤에 적은 것. 다시 연결한 것이 아니면 null */
export function sinceReconnect(log = activeLog.value) {
  const from = resumedHere();
  if (!from || rollover) return null;
  const { mine } = sinceResumed(from, log);
  return { before: from.log, late: mine, links: from.links };
}
/** 다시 연결한 때부터의 것을 옮겨 연 기록. moved = 앞 기록에서 옮겨 온 마지막 순번. [되돌리기]가 읽은 것을 모두 앞 기록에 붙인다 */
let splitOff: { from: string; to: string; moved: number } | null = null;
/** 새 기록에서 정한 덱과 계획은 앞 기록의 것을 덮으므로 [되돌리기]로 옮기지 않는다 */
const PLANS: ReadonlySet<string> = new Set([
  'deck',
  'plan-choices',
  'set-purpose',
  'join-deck',
  'scenario-guess',
  'race-entries',
  'aptitudes',
  'link-parent',
]);
/** 마지막으로 떠난 기록과 그때의 내용 */
let left: { id: string | null; log: readonly TrainingEntry[] } = { id: null, log: [] };

/** 새 육성으로 자동으로 넘어갔을 때 그 전 세션 id([되돌리기]용). 사용자가 다른 세션을 열면 지운다 */
export const rolledFrom = signal<string | null>(null);
/** 그때 만든 기록. [되돌리기]는 이것만 지운다(D407) */
let rolledTo: string | null = null;

/** 자동 새 육성 되돌리기: 이전 세션을 다시 열고 방금 만든 세션은 지운다 */
export async function undoRollover(): Promise<void> {
  const prev = rolledFrom.value;
  const cur = activeId.value === rolledTo ? rolledTo : null;
  const moved = movedOut;
  // 다시 연결하며 갈라졌으면 그 뒤에 읽은 것도 앞 기록의 것이다. 시작 화면의 덱만 뺀다: 하던 육성에는 적지 않는다(D132)
  const split = splitOff?.from === prev && splitOff.to === cur ? splitOff : null;
  rolledFrom.value = null;
  if (!prev) return;
  newRun?.dismiss(prev);
  await openSession(prev, () => {
    if (!cur) return;
    joinFaces(cur, prev);
    // 멈추기 전에 읽던 프레임도 되돌린 기록의 것이다
    const from = live.value?.inFlight.from;
    if (from?.has(cur)) from.add(prev);
  });
  // 여는 사이에 읽은 것까지 붙인다
  if (split && activeId.value === prev && left.id === cur) {
    for (const e of left.log)
      if (e.kind === 'menu') for (const r of e.reads) recordMenu(r, e.turn);
      else if (e.kind === 'deck-seen' ? e.fromEvent : e.seq <= split.moved || !PLANS.has(e.kind))
        activeLog.value = compactLog([...activeLog.value, { ...e, seq: nextSeq(activeLog.value) }]);
    await persistNow();
  }
  if (activeId.value === prev && moved?.from === prev) {
    activeLog.value = compactLog([...activeLog.value, ...moved.entries]);
    schedulePersist();
  }
  // 이전 세션을 열지 못했으면 방금 만든 것을 지우지 않는다
  if (activeId.value === prev && cur && cur !== prev) await removeSession(cur);
}

const keepAfterEnd = (key: string, body: TrainingEntryBody, at: number) => {
  readAfterEnd = [...readAfterEnd, { key, body, at }].slice(-READ_AFTER_END_MAX);
};
function dropAfterEnd(): void {
  readAfterEnd = [];
  menusAfterEnd = [];
}

type MenuRead = Extract<RecognitionEvent, { type: 'training-menu' }>;
type HudEntry = { key: string; body: Extract<TrainingEntryBody, { kind: 'hud' }> };
/** 기록에 적지 않고 화면에만 쓰는 사건 */
const ONLY_SHOWN: ReadonlySet<RecognitionEvent['type']> = new Set([
  'screen',
  'training-skill-rows',
  'training-spots',
]);
const isHud = (x: { key: string; body: TrainingEntryBody }): x is HudEntry => x.body.kind === 'hud';

/** 소스로 인식을 시작한다(진행 중 세션이 없으면 새로 만든다) */
export async function startLive(source: FrameSource): Promise<void> {
  stopLive();
  const gen = ++generation;
  // 시작을 준비하는 사이에 끝날 수도 있다: 먼저 구독해 둔다(놓치면 '인식 준비 중'이 남았다, D87)
  let over: SourceEnd | null = null;
  source.onEnded?.((reason) => {
    over = reason;
    onSourceEnd(source, reason);
  });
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
  // 연결마다 인식기 key가 처음부터 다시 시작하므로 접두어로 구분한다. 기록에 남으므로 앱을 다시 켠 뒤와도 달라야 한다
  const conn = `c${Date.now().toString(36)}-${++conns}`;
  const profiles = loadScreenProfiles();
  registry.register('training:menu-exit', () =>
    menuExitRecognizer({
      active: () =>
        relinking ||
        menuReads.peek().length > 0 ||
        !!specialGains.peek() ||
        menus.length > 0 ||
        unwritten.size() > 0,
      onLeft: function onLeft(seen) {
        if (afterRollover(() => onLeft(seen))) return;
        const turn = latestTurn(state.value)?.turn ?? null;
        leftTrainingMenu(seen, turn);
        // 들고 있는 것도 같다: 턴이 지났을 수 있다
        if (!seen.date || !seen.turns) menus = [];
        if (!seen.date) early = [];
        unwritten.left(seen.date && (seen.turns || (turn != null && turn >= DEBUT_TURN)));
      },
    }),
  );
  const connected = () => live.value?.source === source;
  /** 미뤄 둔 것을 보는 중이면 그것을 받은 때 */
  let receivedAt: number | null = null;
  /** 지금 보는 것을 받은 때. 얼마나 이어졌는지는 이것으로 센다 */
  const readAt = () => receivedAt ?? Date.now();
  /** 기록에 적어도 된다. 미뤄 둔 것은 그사이 연결이 끝났어도 적고, 새 소스로 바꿨으면 그 소스가 끝났어도 버린다 */
  const accepts = () => connected() || (receivedAt !== null && !live.value && conn === lastConn);
  /** 새 연결을 시작하기를 기다린다(`startLink`): run을 그다음으로 미뤘으면 true. 새 기록을 열지 못했고 always가 아니면 버린다 */
  const afterRollover = (run: () => void, always = true): boolean => {
    if (!rollover || !relinking) return false;
    const at = readAt();
    void rollover.then((kept) => {
      if (!kept && !always) return;
      receivedAt = at;
      try {
        run();
      } finally {
        receivedAt = null;
      }
    });
    return true;
  };
  const inFlight: FrameInFlight = { frame: null, resuming: false, from: null };
  const watch = newRunWatch<HudEntry>(
    (hud) => {
      const seen = newRunEvidence(state.value, hud, startSeen());
      const from = resumedHere();
      return seen !== 'no' || !from || from.checked
        ? seen
        : resumedAsOther(resumedState(from), hud);
    },
    () => activeId.value,
  );
  newRun = watch;
  /**
   * 그동안 읽은 훈련 메뉴와 그때 화면의 턴. 인식기는 같은 값을 다시 보내지 않으므로 버리지 않고 들고 있다가, 어느 기록의
   * 턴인지 정해지면 넣는다(D146)
   */
  type Pressed =
    | ({ type: 'training-menu'; key?: string } & TrainingMenuRead)
    | ({ type: 'training-special' } & SpecialGains);
  let menus: { menu: Pressed; turn: number | null }[] = [];
  const holdMenu = (menu: Pressed) => menus.push({ menu, turn: hudAt });
  /** 그것을 받은 기록. 사용자가 다른 기록을 열면 버린다: 턴이 우연히 같으면 거기에 섞인다(2-B3) */
  let menusIn = activeId.value;
  const followSession = () => {
    if (rollover || menusIn === activeId.value) return;
    menusIn = activeId.value;
    menus = [];
  };
  let hudAt: number | null = null;
  /** 아직 기록에 적지 않은 훈련(D240) */
  const unwritten = menuTurnQueue<{ menu: MenuRead; session: string | null }>();
  /**
   * 연결하거나 이은 뒤 턴을 처음 읽기 전에 본 얼굴. 아는 턴은 끊기 전의 것이라, 그대로 적으면 한 메뉴를 두 턴에 본 것으로 셀 수 있다.
   * 이은 뒤 턴이 그대로면 다음 턴을 읽을 때 그 턴에 적힌다: 덜 세는 쪽이다
   */
  let early: { menu: MenuRead; session: string | null; link: string }[] = [];
  /** 연결마다 처음 읽은 턴 */
  let firstTurn: { link: string; turn: number } | null = null;
  /** 어느 육성인지 정해졌다: 들고 있던 얼굴을 적는다. from = 그것을 받은 기록 */
  const writeEarly = (from = activeId.value) => {
    if (firstTurn?.link !== faceConn) return;
    for (const { menu, session, link } of early)
      if (session === from && link === faceConn)
        noteFaces(activeId.value, menu, firstTurn.turn, faceConn);
    early = [];
  };
  /** 어느 육성인지 아직 모른다 */
  const undecided = () => !!rollover || watch.waiting();
  const writeMenus = (list: { menu: MenuRead; session: string | null }[]) => {
    for (const { menu, session } of list) {
      if (session !== activeId.value) continue;
      if (undecided()) holdMenu(menu);
      else if (!state.value.ended) {
        const turn = latestTurn(state.value)?.turn ?? null;
        recordMenu(menu, turn);
        if (firstTurn?.link !== faceConn || early.length)
          early.push({ menu, session, link: faceConn });
        else noteFaces(session, menu, turn, faceConn);
      }
    }
  };
  const settleMenus = () => {
    const now = latestTurn(state.value)?.turn;
    const mine = menus.filter((x) => x.turn !== null && x.turn === now);
    menus = [];
    for (const { menu, turn } of mine)
      if (menu.type === 'training-menu') {
        noteMenu(menu, turn);
        const { key, selected, partners } = menu;
        if (key)
          noteFaces(
            activeId.value,
            { key, selected, ...(partners && { partners }) },
            turn,
            faceConn,
          );
      } else noteSpecial(menu, turn);
  };
  /** 시작 화면 뒤 육성 메인이 이어지기 시작한 때 */
  let backAt: number | null = null;
  /** 다시 연결한 뒤에 적은 턴보다 되돌아갔다: 그 턴들은 앞 육성의 것이고 이제 새 육성이 시작됐다 */
  const turnedBack = (xs: readonly { body: TrainingEntryBody }[]) => {
    const turn = xs[0]?.body.kind === 'hud' ? hudTurn(xs[0].body) : null;
    const read = sinceReconnect()?.late.some((e) => e.kind === 'hud');
    return !!read && turn !== null && turn < (latestTurn(state.value)?.turn ?? 0);
  };
  /** 새 세션으로 넘어간다(덱은 비운 채). 이전 세션은 지우지 않고 남겨 [되돌리기]로 돌아갈 수 있다 */
  const rollOver = (
    xs: { key: string; body: TrainingEntryBody }[],
    // 다시 연결한 뒤 처음 견준 것이면 그사이에 읽은 이벤트와 힌트도 새 육성의 것이다
    split = resumedHere()?.checked === false && !turnedBack(xs),
  ) => {
    if (asked === switches) return;
    // 끝낸 기록의 것이 아니고, 시작 화면을 봤으면 그 뒤에 읽은 것만 옮긴다(`takeEarly`)
    split &&= !state.value.ended && !startSeen();
    const prev = activeId.value;
    const at = readAt();
    if (diagOn.value) debugLog('UmaCapture session new-run');
    const opened = () => {
      // 저장이 끝나기 전에도 늦은 프레임이 온다
      if (inFlight.from?.has(prev)) inFlight.from.add(activeId.value);
      const moved = nextSeq(activeLog.value) - 1;
      if (prev) splitFaces(prev, activeId.value!, split ? (resumed?.links ?? []) : []);
      for (const x of xs) append(x.body, `${conn}:${x.key}`, at);
      splitOff = split ? { from: prev!, to: activeId.value!, moved } : null;
      resumed = null;
    };
    rolling.value = true;
    const going = startSession(undefined, opened, split ? takeResumed : undefined);
    const mine = switches;
    rollover = going.then((kept) => {
      rollover = null;
      rolling.value = false;
      // 그사이 사용자가 다른 기록을 열었으면 새 육성의 것을 거기에 적지 않는다(D242)
      if (kept) {
        // 다른 기록을 여는 중이면 [되돌리기]를 켜지 않는다(D407)
        if (mine === switches) {
          rolledFrom.value = prev;
          rolledTo = activeId.value;
        }
        settleMenus();
        writeEarly(prev);
        menusIn = activeId.value;
      } else {
        menus = [];
        early = [];
      }
      return kept;
    });
  };
  moveResumed = () => {
    if (live.value?.source === source && !rollover && resumedHere()) rollOver([], true);
  };
  /** undo = 더한 것이 아니라 고쳐 적은 것을 되돌린다 */
  const owner = skillOwnerWatch<{ key: string; body: TrainingEntryBody; undo?: () => void }>({
    now: () => ({
      session: activeId.value,
      trainee: state.value.deck.trainee,
      link: faceConn,
    }),
    write: (x) => take(x),
    retract(xs) {
      for (const x of [...xs].reverse()) x.undo?.();
      const keys = new Set(xs.flatMap((x) => (x.undo ? [] : [`${conn}:${x.key}`])));
      readAfterEnd = readAfterEnd.filter((x) => !keys.has(x.key));
      activeLog.value = activeLog.value.filter((x) => !keys.has(x.key));
      schedulePersist();
    },
  });
  /** 읽은 것 하나를 기록에 적는다(어느 기록인지, 새 육성인지 여기서 정한다) */
  const take = (x: { key: string; body: TrainingEntryBody }) => {
    const at = readAt();
    if (isHud(x)) {
      owner.left();
      hudAt = hudTurn(x.body);
      if (hudAt !== null && hudAt !== latestTurn(state.value)?.turn) unwritten.turnRead();
      if (hudAt !== null && firstTurn?.link !== faceConn)
        firstTurn = { link: faceConn, turn: hudAt };
    }
    if (x.body.kind === 'deck-seen') noteStart(`${conn}:${x.key}`, faceConn);
    // 새 세션을 여는 중이면 그 뒤에 이어 적는다
    if (rollover) {
      void rollover.then((kept) => kept && append(x.body, `${conn}:${x.key}`, at));
      return;
    }
    const waiting = state.value.ended;
    // 끝낸 육성에는 더 적지 않는다. 육성 시작 화면이 새로 나오면 새 육성이다(끝내기 전부터 떠 있던 것은 뺀다)
    if (waiting && !isHud(x)) {
      const old = activeLog.value.some((e) => e.key === `${conn}:${x.key}`);
      if (x.body.kind === 'deck-seen' && !old) {
        holdDeck(null);
        rollOver([x]);
      } else if (x.body.kind !== 'deck-seen') keepAfterEnd(`${conn}:${x.key}`, x.body, at);
      return;
    }
    if (x.body.kind === 'deck-seen' && state.value.turns.length) {
      const key = `${conn}:${x.key}`;
      backAt = null;
      holdDeck({
        key,
        at,
        from: activeId.value!,
        // 같은 화면을 다시 읽은 것이면 처음 본 자리 그대로
        after:
          nextDeck?.key === key && nextDeck.after !== undefined
            ? nextDeck.after
            : nextSeq(activeLog.value) - 1,
        deck: x.body.deck,
      });
      if (diagOn.value) debugLog('UmaCapture session next-deck');
      return;
    }
    if (isHud(x)) {
      if (leftover && !state.value.turns.length) {
        const seen = leftoverHud(leftover, x.body);
        // 아직 모르면 적지 않고 기다린다. 시작 화면을 보았으면 새 육성이 시작된 것이라 놓치지 않는다
        const started = activeLog.value.some((e) => e.kind === 'deck-seen');
        if (seen === 'old' || (seen === 'unsure' && !started)) return;
      }
      if (waiting) {
        const seen = newRunEvidence(state.value, x.body, startSeen());
        if (seen !== 'unsure')
          seenAfterEnd = seen === 'yes' ? { ...x, key: `${conn}:${x.key}` } : null;
        keepAfterEnd(`${conn}:${x.key}`, x.body, at);
      }
      const to = watch.hud(x, at);
      if (to === 'hold') {
        // 다시 연결하고 턴보다 먼저 받은 훈련이다: 앞 기록의 턴으로 알고 있다
        const from = resumedHere();
        if (from?.checked === false && !sinceResumed(from).mine.some((e) => e.kind === 'hud')) {
          for (const r of menuReads.peek()) holdMenu({ ...r, type: 'training-menu' });
          const special = specialGains.peek();
          if (special) holdMenu({ ...special, type: 'training-special' });
          // 시기를 늦게 읽었다. 그사이 메뉴를 나갔으면 이미 비워졌다
          menus = menus.map((x) => ({ ...x, turn: x.turn ?? hudAt }));
        }
        clearTrainingMenu();
        if (diagOn.value) debugLog('UmaCapture session new-run?');
      }
      if (typeof to !== 'string') rollOver(to);
      if (waiting || to !== 'append') return;
      if (nextDeck && isLaterTurn(state.value, x.body)) holdDeck(null);
      const from = resumedHere();
      if (from && !from.checked) from.checked = settlesRun(resumedState(from), x.body);
    }
    append(x.body, `${conn}:${x.key}`, at);
    if (isHud(x) && menus.length) settleMenus();
    if (isHud(x)) writeEarly();
    if (diagOn.value) {
      const line = matchDiag(x.body, {
        events: deckEvents.value?.index ?? null,
        skills: skills.value,
        tiers: tiers.value,
      });
      if (line) debugLog(line);
    }
  };
  /** 스킬 화면에서 산 뒤의 스킬 Pt와, 들어오기 전에 오른 스킬 Pt(D503). 누구의 화면인지는 프레임을 다 읽은 뒤에 안다(D375) */
  const learnedPt = learnedPtWatch(() => `${activeId.value} ${faceConn}`);
  /** 이 프레임의 스킬 화면에서 읽은 값. null = 못 읽음, 없음 = 읽은 것이 바뀌지 않았거나 스킬 화면이 아님 */
  let ptRead: number | null | undefined;
  const settlePt = () => {
    const read = ptRead;
    ptRead = undefined;
    if (otherRunner.value) return learnedPt.clear();
    if (read === undefined) return;
    if (read === null) return learnedPt.unread();
    // 다시 연결하고 육성 메인에서 같은 육성인지 견주기 전이면 남의 화면일 수 있다: 적지 않아도 메인에서 Pt를 읽는다
    const ready = !undecided() && !state.value.ended && resumedHere()?.checked !== false;
    const known = owner.unpicked() ? (latestTurn(state.value)?.skillPt ?? null) : null;
    const pt = learnedPt.read(read, ready, known);
    const id = activeId.value;
    const was = activeLog.value.findLast((e) => e.kind === 'hud');
    const hud = pt == null ? null : hudWithSkillPt(activeLog.value, pt);
    if (pt == null || !id || !was || !hud) return;
    const before = spent.value.get(id);
    const learned = resumedHere()?.learned;
    const earlier = learned?.get(hud.key);
    learned?.set(hud.key, pt);
    append(hud.body, hud.key, readAt());
    owner.wrote({
      ...hud,
      undo: () => {
        activeLog.value = activeLog.value.map((e) =>
          e.kind === 'hud' && e.key === hud.key ? was : e,
        );
        if (earlier === undefined) learned?.delete(hud.key);
        else learned?.set(hud.key, earlier);
        if (before !== undefined) spent.value = new Map(spent.value).set(id, before);
      },
    });
    if (diagOn.value) debugLog(`UmaCapture session learned-pt=${pt}`);
  };
  const keeper = createFrameKeeper();
  const frameDone = () => {
    inFlight.frame = null;
    if (live.value?.source === source && inFlight.resuming) relink(live.value);
  };
  const frameBegan = (frame: Frame) => {
    // 읽다가 그만둔 프레임은 끝을 알리지 않는다
    if (inFlight.frame !== frame) frameDone();
    inFlight.frame = frame;
  };
  /** 멈추기 전의 프레임을 읽고 있다 */
  const held = () => paused.value || inFlight.resuming;
  /** 그 프레임을 읽는 사이 사용자가 다른 기록을 열었다 */
  const strayed = () => held() && inFlight.from?.has(activeId.value) === false;
  /** 이 연결에서 마지막으로 본 화면. `screenKind`와 달리 연결이 끝나도 남는다 */
  let screen: ScreenKind | null = null;
  /** 프레임 하나를 다 읽었다 */
  const frameRead: NonNullable<PipelineOptions['onFrame']> = (info, stats) => {
    if (strayed()) {
      ptRead = undefined;
      return;
    }
    if (accepts()) {
      const was = otherRunner.value;
      owner.frame();
      settlePt();
      if (diagOn.value && was !== otherRunner.value)
        debugLog(`UmaCapture session skills other=${otherRunner.value ? 1 : 0}`);
    }
    if (connected()) frames.value = stats.processed;
    keepWatching(source);
    followSession();
    if (accepts() && !held() && !rollover) {
      const x = watch.frame(info.kind === 'training-hud', readAt());
      if (x) rollOver(x);
    }
    const on = trainingCover(info, profiles, readingFrom());
    if (accepts() && !held()) {
      // 시작을 취소하고 돌아왔는데 값이 그대로면 HUD 사건이 오지 않는다. 메인이 가리지 않은 채 이어지면 하던 육성이다
      if (!startSeen() || watch.waiting() || info.kind !== 'training-hud' || on) backAt = null;
      else if (readAt() - (backAt ??= readAt()) >= NEW_RUN_STILL_MS) holdDeck(null);
    }
    if (connected()) {
      watchFrame(info.kind, on);
      if (!held()) watchLeft(info.kind, !!on, latestTurn(state.value)?.turn ?? null);
    }
    if (accepts()) writeMenus(unwritten.frame(info.kind, on));
    // 바꾼 앞 소스의 늦은 프레임이다(D446)
    if (!connected()) return;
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
  };
  const pipeline = createCapturePipeline({
    source: {
      kind: source.kind,
      label: source.label,
      stop: () => source.stop(),
      // 당겨 온 때부터 읽는 것으로 친다: 분석기를 양보하며 기다리는 사이에도 멈출 수 있다
      async *frames() {
        for await (const frame of source.frames()) {
          frameBegan(frame);
          yield frame;
          frameDone();
        }
      },
    },
    analyzer: frameAnalyzerClient(assetBase),
    profiles,
    registry,
    ocr: ocrEngine(assetBase),
    recognizer: { factorNames: skillNames.value },
    // 안드로이드는 네이티브가 같은 기준으로 이미 거른다. 여기서 또 거르면 부탁해 받은 프레임(keepWatching)이 버려진다
    sampler: { fps: 2, skipSimilar: source.kind !== 'android' },
    onEvent: function onEvent(e): void {
      if (!accepts()) return;
      if (afterRollover(() => onEvent(e), ONLY_SHOWN.has(e.type))) return;
      followSession();
      if (strayed()) return;
      if (e.type === 'screen') {
        batch(() => {
          // 스킬을 사지 않고 돌아오면 값이 그대로라 HUD 사건은 오지 않는다(D406)
          if (e.kind === 'training-hud') owner.left();
          else if (leavesSkills(e.kind)) owner.away();
          else if (e.kind === 'training-skills') owner.entered();
          screen = e.kind;
          learnedPt.screen(e.kind);
          if (!connected()) return;
          screenKind.value = e.kind;
          onScreen(e.kind);
          if (e.kind === 'training-event') onEventScreen();
        });
        return;
      }
      if (e.type === 'training-skill-rows') {
        onSkillRows(e);
        owner.rows(e);
        ptRead = e.skillPt ?? null;
        return;
      }
      if (e.type === 'training-spots') {
        // 멈추기 직전에 읽던 프레임의 것이 늦게 오면 버린다
        if (connected() && !held()) onSpots(e, conn, screen);
        return;
      }
      if (e.type === 'training-skill') onSkillRead(e);
      if (e.type === 'training-menu') {
        // 어느 육성인지 아직 모르면 들고 있고, 끝낸 육성의 것은 받지 않는다
        if (undecided()) holdMenu(e);
        else if (!state.value.ended) {
          const turn = latestTurn(state.value)?.turn ?? null;
          noteTrainingMenu(e, turn);
          unwritten.add({ menu: e, session: activeId.value });
        } else
          menusAfterEnd = [...menusAfterEnd, { menu: e, turn: hudAt }].slice(-READ_AFTER_END_MAX);
        return;
      }
      if (e.type === 'training-special') {
        if (undecided()) holdMenu(e);
        else if (!state.value.ended) noteSpecial(e, latestTurn(state.value)?.turn ?? null);
        // 덱의 모두가 모이지 않는 판이 있는지 본다
        if (diagOn.value)
          debugLog(
            `UmaCapture special faces=${e.partners?.length ?? 'n'} read=${e.gains.filter((g) => g != null).length} build=${e.buildPt ?? 'n'}`,
          );
        return;
      }
      const x = entryFromRecognition(e);
      if (!x) return;
      if (e.type === 'training-skill') {
        // 누구의 스킬 화면인지는 프레임의 줄을 다 읽은 뒤에 안다(D375)
        if (screen === 'training-skills') owner.skill(e, x);
        else if (!otherRunner.value) {
          take(x);
          const batch = LEARNED_KEY.exec(e.key)?.[2];
          if (batch) learnedPt.learned(batch);
        }
        return;
      }
      take(x);
    },
    diagnostics: () => diagOn.value,
    // 안드로이드 소스(T19): 영역 후보(상태 표시줄 아래 안전 영역 등)와 프레임에 찍힌 앱 오버레이(전체 화면 공유:
    // 버블·패널). 가져오기와 같은 연결 — 패널을 연 채 육성해도 패널 아래 탐침을 판정에서 뺀다
    areaCandidates: () =>
      (source as { areaCandidates?: () => readonly NormRect[] }).areaCandidates?.() ?? [],
    occlusions: () => (source as { occlusions?: () => readonly NormRect[] }).occlusions?.() ?? [],
    // 진단을 켰을 때만 숫자·id 로그(안드로이드 디버그 빌드는 logcat "Capacitor/Console": grep UmaCapture)
    debug: () => (diagOn.value ? debugLog : null),
    async beforeIngest(frame) {
      frameBegan(frame);
      // 녹화 영상에는 [지금 화면 저장]이 없다
      if (source.kind !== 'video') await keeper.hold(frame);
    },
    onFrame(info, stats) {
      keeper.settle(info.kind);
      if (!afterRollover(() => frameRead(info, stats))) frameRead(info, stats);
      frameDone();
    },
  });
  batch(() => {
    live.value = { source, pipeline, conn, keeper, inFlight };
    lastConn = conn;
    paused.value = false;
    ended.value = null;
    frames.value = 0;
    lastFrame.value = null;
    screenKind.value = null;
    onScreen(null);
    clearSpots();
  });
  startLink(conn, false);
  if (over) return onSourceEnd(source, over);
  void pipeline.run().then(
    // 프레임이 더 오지 않는데 끝났다는 알림을 받지 못한 경우
    () => onSourceEnd(source, 'ended'),
    (e) => {
      log.warn('인식 중단', e instanceof Error ? e.name : 'error');
      onSourceEnd(source, 'error');
    },
  );
}

type SourceEnd = 'stopped' | 'ended' | 'error';

/** 소스가 끝남. 앱이 끊었으면 이미 `live`가 비어 있어 아무 일도 하지 않는다 */
function onSourceEnd(source: FrameSource, reason: SourceEnd): void {
  if (live.value?.source !== source) return;
  // 녹화 영상이 끝까지 재생된 것은 정상 종료다
  if (reason === 'error' || source.kind !== 'video')
    ended.value = reason === 'error' ? 'error' : 'ended';
  stopLive();
}

/** 이은 뒤의 첫 프레임부터 새 연결로 친다 */
function relink(s: NonNullable<typeof live.value>): void {
  s.inFlight.resuming = false;
  s.inFlight.from = null;
  startLink(s.conn, true);
}

export function pauseLive(on: boolean): void {
  const s = live.value;
  if (!s || paused.value === on) return;
  if (on) {
    s.pipeline.pause();
    stopFrameWatch();
    s.inFlight.resuming = false;
    s.inFlight.from ??= new Set([activeId.value]);
  } else {
    s.pipeline.resume();
    if (s.inFlight.frame) {
      s.inFlight.resuming = true;
      startFrameWatch(true);
    } else relink(s);
  }
  batch(() => {
    paused.value = on;
    onScreen(null);
    clearSpots();
  });
}

export function stopLive(): void {
  generation++;
  const s = live.value;
  if (!s) return;
  stopFrameWatch();
  // 먼저 비운다: 멈추는 소스가 바로 알리는 'stopped'를 공유가 끝난 것으로 받지 않게(onSourceEnd)
  batch(() => {
    live.value = null;
    paused.value = false;
    screenKind.value = null;
    onScreen(null);
    clearSpots();
  });
  s.keeper.close();
  s.pipeline.stop();
  void persistNow();
}

/** 지금 화면 한 장을 보관함에 넣는다. 사용자가 눌렀을 때만 부른다 */
export async function saveScreen(): Promise<SnapshotResult> {
  const keeper = live.value?.keeper;
  if (!keeper) return { status: 'none' };
  return keeper.save((image) => intents.send('screens.add', { image, name: m.live.snapshot.name }));
}
