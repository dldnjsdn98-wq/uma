/**
 * 게임 화면 실시간 인식 화면 상태(CAP-01·07). 모듈 수준 시그널이라 화면을 오가도 인식이 이어진다.
 * 프레임은 메모리에서만 처리하고 전송하지 않는다. 미리보기 축소본도 메모리에만 둔다. 저장하는 것은 사용자가
 * [지금 화면 저장]을 눌렀을 때의 한 장뿐이다(`saveScreen`).
 */
import { batch, computed, signal } from '@preact/signals';
import { createId, createLogger } from '@uma/core';
import {
  createCapturePipeline,
  createFrameKeeper,
  createRecognizerRegistry,
  loadScreenProfiles,
  registerDefaultRecognizers,
  type CapturePipeline,
  type FrameKeeper,
  type FrameSource,
  type SnapshotResult,
  type NormRect,
  type RecognitionEvent,
  type ScreenKind,
} from '@uma/capture';
import { isVisible } from '@uma/data';
import type { IntentResult } from '@uma/schema';
import type { ServerDates } from '@uma/schema/data';
import { ASSET_BASE, getPlatform, intents, persisted } from '@uma/runtime';
import { absoluteAssetBase, frameAnalyzerClient } from '@uma/workers/vision';
import { ocrEngine } from '@uma/workers/ocr';
import {
  applyEvent,
  clearApplied,
  emptyLive,
  payloadOf,
  setThreshold,
  summaryOf,
  changeSummary,
  newSummary,
  toFactorEntryInput,
  type FactorEntryOut,
  type FactorIndividual,
  type NewSummary,
  type OwnershipLike,
  type LiveReview,
  type LiveTarget,
} from './live-review.ts';
import { liveStore } from './live-store.ts';
import {
  candidatesLogLine,
  frameLogLine,
  toFrameDiag,
  type AndroidGameArea,
  type FrameDiag,
} from '@uma/capture';
import { ownership } from '@uma/feature-collection/selectors';
import { appSettings, includeUnreleased } from '@uma/feature-shell/selectors';
import { catalog } from './catalog.ts';
import { factorDictionary, supportNameList } from './live-dictionaries.ts';
import { m } from './messages.ts';
import { endRerollRun, onReroll, rerollClears, startRerollRun } from './reroll-state.ts';

const log = createLogger('imports.live');

/**
 * 화면 프로필: 앱 기본(실기기 보정값). 자동화 브라우저(e2e, `navigator.webdriver`)에서만 페이지가 넣은
 * 합성 화면 프로필(`__umaScreenProfiles`)로 바꿀 수 있다(합성 녹화 영상 시험용, 검증해 읽음).
 * 일반 브라우저·앱에서는 전역 값을 보지 않는다.
 */
function screenProfiles() {
  const automated = typeof navigator !== 'undefined' && navigator.webdriver === true;
  const override = automated
    ? (globalThis as { __umaScreenProfiles?: unknown }).__umaScreenProfiles
    : undefined;
  return override === undefined ? loadScreenProfiles() : loadScreenProfiles(override);
}

export const settings = persisted(liveStore);

export interface LiveSession {
  source: FrameSource;
  pipeline: CapturePipeline;
  keeper: FrameKeeper;
}

export const session = signal<LiveSession | null>(null);
export const screenKind = signal<ScreenKind | null>(null);
export const paused = signal(false);
export const frames = signal(0);
export const lastMs = signal(0);
/** 마지막 프레임 판정 요약(개발용 진단, 숫자·이름만) */
export const lastFrame = signal<FrameDiag | null>(null);
/**
 * 개발용 진단(안드로이드·데스크톱 + 설정 '인식 진단'). 화면 수명과 무관하게 설정을 따른다: 전에는 가져오기 화면의
 * 상태 줄이 켜고 화면을 벗어나면 껐기 때문에, 다른 화면으로 가면 인식은 계속되는데 진단 줄(frame·card·lb)만 멈췄다(APK 106).
 */
export const diagEnabled = computed(() => {
  const on = appSettings.value.showPreview;
  try {
    return on && getPlatform().kind !== 'web';
  } catch {
    return false; // 실행 환경 준비 전
  }
});

/** 진단 로그 출력(숫자·id만, 프레임 그림·픽셀은 넣지 않는다) */
const debugLog = (line: string) => console.info(line);
export const ended = signal<'ended' | 'error' | null>(null);
export const preview = signal<ImageBitmap | null>(null);
/** 사용자가 지정한 인식 영역(정규화). null이면 자동 */
export const manualArea = signal<NormRect | null>(null);
export const live = signal<LiveReview>(emptyLive());
/** 마지막으로 처리한 프레임 시각(ms). 진단 줄이 옛 값인지 보이는 데 쓴다 */
export const lastFrameAt = signal<number | null>(null);
/** 진단 줄의 "N초 전"을 갱신하는 1초 시계(인식 중에만 돈다) */
export const clock = signal(Date.now());
let clockTimer: ReturnType<typeof setInterval> | null = null;
export const summary = computed(() => summaryOf(live.value));
/** 지금 보유(보유를 다 읽기 전이면 null) */
export const ownedNow = computed<OwnershipLike | null>(() =>
  ownership.ready.value ? ownership.all() : null,
);

/** 보유가 아닐 때 목록에서 숨는지('미출시 포함' 설정 기준, DOM-08) */
const hiddenWhenNotOwned = computed(() => {
  const view = catalog.value?.view;
  const inc = includeUnreleased.value;
  const dates: Record<'cards' | 'supports', Map<string, ServerDates>> = {
    cards: new Map(view?.cards.map((c) => [c.id, c.dates])),
    supports: new Map(view?.supports.map((s) => [s.id, s.dates])),
  };
  return (target: 'cards' | 'supports', id: string) => {
    const d = dates[target].get(id);
    return d ? !isVisible(d, inc) : false;
  };
});

/** "보유에 없던 N종"(CAP-03): 대상별. 보유를 다 읽기 전이면 null */
export const newCounts = computed<Record<'cards' | 'supports', NewSummary> | null>(() => {
  const owned = ownedNow.value;
  if (!owned) return null;
  const hidden = hiddenWhenNotOwned.value;
  return {
    cards: newSummary(live.value, 'cards', owned, (id) => hidden('cards', id)),
    supports: newSummary(live.value, 'supports', owned, (id) => hidden('supports', id)),
  };
});

/** 반영 전 변경 요약(보유 selector를 읽으므로 보유가 바뀌면 다시 계산) */
export const changes = computed(() =>
  ownedNow.value ? changeSummary(payloadOf(live.value), ownedNow.value) : null,
);

// 자동 선택 기준은 저장된 설정을 따른다
let thresholdSynced = false;
function syncThreshold() {
  if (thresholdSynced || !settings.loaded.value) return;
  thresholdSynced = true;
  live.value = setThreshold(live.value, settings.value.value.threshold);
}

export async function changeThreshold(t: number): Promise<void> {
  live.value = setThreshold(live.value, t);
  await settings.update((s) => ({ ...s, threshold: live.value.threshold })).catch(() => undefined);
}

/** 비슷한 프레임도 보내 달라고 소스에 부탁하는 시간(안드로이드). 프레임마다 다시 부탁한다 */
const PASS_SIMILAR_MS = 3000;

let lastPreviewAt = -Infinity;
/** startLive 호출 순번(겹친 호출 중 마지막 것만 산다) */
let generation = 0;

/** 새 소스로 인식을 시작한다(기존 세션은 끝낸다) */
export async function startLive(source: FrameSource): Promise<void> {
  stopLive(); // 이전 세션을 끝내고 순번을 올린다
  const gen = ++generation;
  syncThreshold();
  const assetBase = absoluteAssetBase(ASSET_BASE);
  const registry = createRecognizerRegistry();
  registerDefaultRecognizers(registry);
  const [names, supportNames] = await Promise.all([factorDictionary(), supportNameList()]);
  if (gen !== generation) {
    // 사전을 읽는 사이 다른 소스로 다시 시작했다: 이 소스는 버린다
    source.stop();
    return;
  }
  const keeper = createFrameKeeper();
  const pipeline = createCapturePipeline({
    source,
    analyzer: frameAnalyzerClient(assetBase),
    profiles: screenProfiles(),
    registry,
    ocr: ocrEngine(assetBase),
    recognizer: { factorNames: names, supportNames, rerollClears },
    // 재획득 화면은 줄만 조금씩 움직여 비슷한 프레임으로 걸러지기 쉽다. 회차 확인에도 이어진 두 장이 필요하다
    sampler: { fps: 3, skipSimilar: () => screenKind.value !== 'factor-reroll' },
    manualArea: () => manualArea.value,
    diagnostics: () => diagEnabled.value,
    // 진단을 켰을 때만 숫자·id 로그. 안드로이드 디버그 빌드는 logcat "Capacitor/Console", 데스크톱은 --enable-logging
    // --log-file=…로 남긴 파일에 나간다(grep UmaCapture)
    debug: () => (diagEnabled.value ? debugLog : null),
    // 소스가 게임 영역 후보를 내면(안드로이드 T19: 가운데 9:16 기둥 등) 분석기 후보에 더한다
    areaCandidates: () =>
      (source as { areaCandidates?: () => readonly NormRect[] }).areaCandidates?.() ?? [],
    // 프레임에 찍힌 앱 오버레이(안드로이드 전체 화면 공유: 버블·패널, T19 소스의 occlusions())
    occlusions: () => (source as { occlusions?: () => readonly NormRect[] }).occlusions?.() ?? [],
    onEvent(e) {
      // 끊은 연결이 늦게 낸 회차를 새 연결의 것과 섞지 않는다
      if (e.type === 'factor-reroll' && session.value?.source !== source) return;
      onEvent(ofConnection(gen, e));
    },
    async beforeIngest(frame) {
      // 녹화 영상에는 [지금 화면 저장]이 없다
      if (source.kind !== 'video') await keeper.hold(frame);
      // 미리보기: 1초에 한 장, 폭 220 축소본(메모리에만)
      if (frame.at - lastPreviewAt < 1000 || 'data' in frame.pixels) return;
      lastPreviewAt = frame.at;
      const small = await createImageBitmap(frame.pixels as ImageBitmap, {
        resizeWidth: 220,
        resizeQuality: 'low',
      });
      if (session.value?.source !== source) {
        small.close(); // 그 사이 연결을 끊었다
        return;
      }
      preview.value?.close();
      preview.value = small;
    },
    onFrame(info, stats) {
      keeper.settle(info.kind);
      if (info.kind === 'factor-reroll') source.passSimilar?.(PASS_SIMILAR_MS);
      frames.value = stats.processed;
      lastFrame.value = toFrameDiag(info);
      lastFrameAt.value = Date.now();
      lastMs.value = Math.round(stats.lastMs);
      if (diagEnabled.value) {
        const game = (source as { gameArea?: () => AndroidGameArea | null }).gameArea?.() ?? null;
        debugLog(frameLogLine(info, stats.lastMs, game));
        // 판정 못 한 화면은 후보마다 어긋난 탐침 색(화면 배치 보정 근거)
        if (info.kind === 'other' && info.candidates?.length)
          debugLog(candidatesLogLine(info, info.candidates));
      }
    },
  });
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(() => (clock.value = Date.now()), 1000);
  batch(() => {
    session.value = { source, pipeline, keeper };
    paused.value = false;
    ended.value = null;
    frames.value = 0;
    lastFrame.value = null;
    screenKind.value = null;
  });
  startRerollRun();
  lastPreviewAt = -Infinity;
  source.onEnded?.((reason) => onSourceEnded(source, reason));
  void pipeline.run().then(
    () => {
      // 이름 사전을 읽는 사이 공유가 끝났으면 위 알림을 놓친다: 프레임이 끝난 것으로 안다
      if (source.kind !== 'video') onSourceEnded(source, 'ended');
    },
    (e: unknown) => {
      log.warn('인식 중단', e instanceof Error ? e.name : 'error');
      onSourceEnded(source, 'error');
    },
  );
}

/**
 * 소스가 끝났다. 화면 연결이면 연결을 풀고 끊긴 상태로 바꾼다: 안드로이드는 공유가 하나라, 육성 도우미가 끊으면
 * 여기에도 'stopped'로 온다(직접 끊을 때는 stopLive가 세션을 먼저 비워 여기 오지 않는다). 전에는 그것을 넘겨
 * 연결된 것처럼 남았다(APK 118). 녹화 영상은 다 읽은 결과를 볼 수 있게 연결을 남긴다
 */
function onSourceEnded(source: FrameSource, reason: 'stopped' | 'ended' | 'error'): void {
  if (session.value?.source !== source) return;
  if (source.kind !== 'video') stopLive();
  else if (reason === 'stopped') return;
  ended.value = reason === 'error' ? 'error' : 'ended';
}

/** 인자의 줄과 사람 번호는 연결마다 처음부터 다시 매겨진다. 앞의 연결에서 남은 줄과 섞이지 않게 구별한다 */
export function ofConnection(gen: number, e: RecognitionEvent): RecognitionEvent {
  if (e.type !== 'factor') return e;
  const mark = (id: string) => `${gen}:${id}`;
  return {
    ...e,
    key: mark(e.key),
    ...(e.owner && {
      owner: {
        ...e.owner,
        id: mark(e.owner.id),
        ...(e.owner.self && { self: mark(e.owner.self) }),
      },
    }),
  };
}

function onEvent(e: RecognitionEvent): void {
  if (e.type === 'screen') {
    screenKind.value = e.kind;
    return;
  }
  if (e.type === 'factor-reroll') {
    onReroll(e);
    return;
  }
  live.value = applyEvent(live.value, e);
}

export function pauseLive(on: boolean): void {
  const s = session.value;
  if (!s) return;
  if (on) s.pipeline.pause();
  else s.pipeline.resume();
  paused.value = on;
}

/** 연결 해제. 후보 목록은 남긴다 */
export function stopLive(): void {
  generation++;
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
  const s = session.value;
  if (!s) return;
  endRerollRun();
  batch(() => {
    session.value = null;
    screenKind.value = null;
    paused.value = false;
    preview.value?.close();
    preview.value = null;
  });
  s.keeper.close();
  s.pipeline.stop();
}

/** 지금 화면 한 장을 보관함에 넣는다. 사용자가 눌렀을 때만 부른다 */
export async function saveScreen(): Promise<SnapshotResult> {
  const keeper = session.value?.keeper;
  if (!keeper) return { status: 'none' };
  return keeper.save((image) => intents.send('screens.add', { image, name: m.live.snapshot.name }));
}

export function resetLive(): void {
  stopLive();
  live.value = emptyLive(live.value.threshold);
}

export interface ApplyOutcome {
  ok: boolean;
  text: string;
  /** 만든 인자 개체 id(본인이 먼저). 화면은 옮기지 않는다 */
  created?: string[];
}

/** 선택한 항목을 반영하는 중인지 */
export const applying = signal(false);

/** 선택한 항목 반영. 이미 반영하는 중이면 아무것도 하지 않는다(같은 인자가 두 번 가지 않게, 알릴 문구 없음) */
export async function applyLive(targets: readonly LiveTarget[]): Promise<ApplyOutcome> {
  if (applying.value) return { ok: false, text: '' };
  applying.value = true;
  try {
    return await applySelected(targets);
  } finally {
    applying.value = false;
  }
}

/**
 * 보유·돌파는 collection.applyOwnership, 인자는 factors.addIndividual(없으면 임시 보관).
 * 보유만 반영되고 인자가 실패하면 반영한 행은 지우고(다시 눌러도 남은 인자만 보낸다) ok는 false로 알린다
 */
async function applySelected(targets: readonly LiveTarget[]): Promise<ApplyOutcome> {
  const p = payloadOf(live.value);
  const cards = targets.includes('cards') ? p.cards : [];
  const supports = targets.includes('supports') ? p.supports : [];
  const individuals = targets.includes('factors') ? p.individuals : [];
  const parts: string[] = [];
  /** 반영한 행 */
  const applied: string[] = [];
  const created: string[] = [];
  let failed = false;
  if (cards.length || supports.length) {
    if (!intents.has('collection.applyOwnership'))
      return { ok: false, text: m.review.noCollection };
    try {
      const r = await intents.send('collection.applyOwnership', { cards, supports });
      parts.push(m.live.appliedOwnership(r.added, r.changed));
      if (cards.length) applied.push(...p.keys.cards);
      if (supports.length) applied.push(...p.keys.supports);
    } catch {
      return { ok: false, text: m.review.applyFailed };
    }
  }
  if (individuals.length) {
    const r = await sendIndividuals(individuals);
    applied.push(...r.applied);
    created.push(...r.created);
    if (!applied.length) return { ok: false, text: m.review.applyFailed };
    failed = r.failed;
    const { sent, people } = r;
    if (sent) parts.push((r.direct ? m.live.appliedFactors : m.live.stashedFactors)(sent, people));
    if (failed) parts.push(m.live.factorsFailed);
  }
  if (!applied.length) return { ok: false, text: '' };
  live.value = clearApplied(live.value, applied);
  return { ok: !failed, text: parts.join(' · '), created };
}

/** 사람마다 개체 하나를 만든다. 중간에 실패하면 거기서 멈춘다: 보낸 사람의 행만 applied에 있다 */
async function sendIndividuals(individuals: readonly FactorIndividual[]) {
  const direct = intents.has('factors.addIndividual');
  const applied: string[] = [];
  const created: string[] = [];
  let sent = 0;
  let people = 0;
  let failed = false;
  try {
    for (const { cardId, factors, keys } of individuals) {
      if (direct) {
        const { individualId } = await intents.send('factors.addIndividual', {
          factors: factors.map(toFactorEntryInput),
          source: 'capture',
          ...(cardId && { cardId }),
        });
        created.push(individualId);
      } else await stashFactors(factors);
      applied.push(...keys);
      sent += factors.length;
      people++;
    }
  } catch {
    failed = true;
  }
  return { direct, applied, created, sent, people, failed };
}

/**
 * 본인 것으로 골라진 인자만 저장한다(안드로이드 버블, intent `imports.applyFactors`). [반영]과 같은 규칙이고, 담겠다고 한
 * 계승 근원과 보유·돌파는 앱에 남긴다. 하나도 저장하지 못하면 던진다
 */
export async function applyOwnFactors(): Promise<IntentResult<'imports.applyFactors'>> {
  const mine = payloadOf(live.value).individuals.filter((x) => x.own);
  if (applying.value || !mine.length) return { saved: 0, individualIds: [] };
  applying.value = true;
  try {
    const r = await sendIndividuals(mine);
    if (r.failed && !r.sent) throw new Error(m.review.applyFailed);
    live.value = clearApplied(live.value, r.applied);
    return { saved: r.sent, individualIds: r.created, ...(r.failed && { failed: true }) };
  } finally {
    applying.value = false;
  }
}

/** 인자 평가가 없으면 임시로 보관한다 */
const stashFactors = (factors: FactorEntryOut[]) =>
  settings.update((s) => ({
    ...s,
    pendingFactors: [
      ...s.pendingFactors.slice(-49),
      {
        id: createId('capf'),
        createdAt: new Date().toISOString(),
        factors: factors.map(({ confirmed: _, ...f }) => f),
      },
    ],
  }));

/** 지금 보내는 중인 보관 묶음 id(보관 목록에서 지울 때까지) */
export const sendingPending = signal<ReadonlySet<string>>(new Set());

/**
 * 임시 보관한 인자 묶음을 인자 평가로 보내고 보관 목록에서 지운다. 실패하면 알릴 문구, 되면 null.
 * 이미 보내는 중인 묶음은 다시 보내지 않는다(개체가 둘 생기지 않게)
 */
export async function sendPending(id: string): Promise<string | null> {
  const set = settings.value.value.pendingFactors.find((x) => x.id === id);
  if (!set || sendingPending.value.has(id)) return null;
  sendingPending.value = new Set([...sendingPending.value, id]);
  try {
    await intents.send('factors.addIndividual', {
      factors: set.factors.map(toFactorEntryInput),
      source: 'capture',
    });
    return (await removePending(id)) && m.live.pendingSentNotRemoved;
  } catch {
    return m.live.pendingSendFailed;
  } finally {
    sendingPending.value = new Set([...sendingPending.value].filter((x) => x !== id));
  }
}

/** 보관한 인자 묶음을 지운다. 실패하면 알릴 문구, 되면 null */
export async function removePending(id: string): Promise<string | null> {
  try {
    await settings.update((s) => ({
      ...s,
      pendingFactors: s.pendingFactors.filter((x) => x.id !== id),
    }));
    return null;
  } catch {
    return m.live.pendingRemoveFailed;
  }
}
