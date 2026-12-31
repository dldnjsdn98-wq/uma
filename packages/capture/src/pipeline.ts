/**
 * 캡처 파이프라인: FrameSource → 샘플러 → 분석기(판별·스크롤) → 화면 종류별 인식기 → 사건.
 * 프레임은 한 번에 하나씩 처리한다(처리 중에는 다음 프레임을 당겨 오지 않아 밀린 프레임이 쌓이지 않는다).
 * 프레임은 메모리에서만 다루고 저장·전송하지 않는다.
 */
import type {
  Frame,
  FrameSource,
  NormRect,
  RecognitionEvent,
  ScreenKind,
  ScreenProfile,
} from '@uma/schema/capture';
import type { FrameInfo } from '@uma/vision';
import { closeFrame } from './frame.ts';
import { createSampler, type SamplerOptions, type SamplerStats } from './sampler.ts';
import type {
  AnalyzedFrame,
  FrameAnalyzerPort,
  RecognizerContext,
  RecognizerOptions,
  RecognizerRegistry,
  ScreenRecognizer,
} from './registry.ts';
import type { OcrEngine } from '@uma/vision';

/** 진단 로그: 프레임당 인식기 줄 상한(목록 첫 화면은 카드 줄 + 돌파 줄이 카드 수의 두 배쯤이라 12줄이면 돌파 줄이 잘렸다) */
export const DEBUG_LINES_PER_FRAME = 60;

export interface PipelineOptions {
  source: FrameSource;
  analyzer: FrameAnalyzerPort;
  profiles: readonly ScreenProfile[];
  registry: RecognizerRegistry;
  ocr?: OcrEngine | null;
  sampler?: SamplerOptions;
  recognizer?: RecognizerOptions;
  /** 사용자가 지정한 인식 영역(프레임마다 다시 읽는다). null이면 자동 */
  manualArea?: () => NormRect | null;
  /** 개발용 판정 진단(FrameInfo.candidates)을 켤지(프레임마다 다시 읽는다). 비용이 커서 진단 화면에서만 */
  diagnostics?: () => boolean;
  /**
   * 게임 영역 후보(정규화, 프레임 기준, 프레임마다 다시 읽는다). 예: 안드로이드(T19)의 "가운데 9:16 기둥" 후보.
   * 분석기 자체 후보(자동 자르기·전체·가운데 기둥)와 판정 점수로 겨루고, 이기면 같은 소스 동안 고정된다.
   */
  areaCandidates?: () => readonly NormRect[];
  /**
   * 프레임에 찍힌 앱 자신의 오버레이(안드로이드 버블·패널, 전체 화면 공유일 때) 사각형(정규화, 프레임 기준, 프레임마다
   * 다시 읽는다). 화면 판정은 그 안의 탐침을 빼고 하고, 인식기는 그와 겹치는 카드를 읽지 않는다(T19 `occlusions()`).
   */
  occlusions?: () => readonly NormRect[];
  /**
   * 진단 로그(프레임마다 다시 읽는다, 없거나 null이면 끔): 인식기가 숫자·id만 담은 줄을 보낸다.
   * 프레임마다 DEBUG_LINES_PER_FRAME줄까지만 보내고 나머지는 개수만 한 줄로 알린다.
   */
  debug?: () => ((line: string) => void) | null;
  onEvent(e: RecognitionEvent): void;
  /**
   * 분석기로 넘기기 직전(소유권이 넘어가기 전). 미리보기 축소본을 만들 때 쓴다.
   * 프레임을 닫거나 보관하지 말 것(필요하면 createImageBitmap으로 작은 사본을 만든다).
   */
  beforeIngest?(frame: Frame): void | Promise<void>;
  /** 프레임 하나를 처리할 때마다(상태 표시) */
  onFrame?(info: FrameInfo, stats: PipelineStats): void;
}

export interface PipelineStats {
  sampler: SamplerStats;
  processed: number;
  /** 화면 종류별 처리 프레임 수 */
  byKind: Partial<Record<ScreenKind, number>>;
  /** 마지막 프레임 처리 시간(ms, 분석+인식) */
  lastMs: number;
  /** 처리 중 오류 수(프레임 하나가 실패해도 계속한다) */
  errors: number;
}

export interface CapturePipeline {
  /** 소스가 끝나거나 stop()할 때까지 */
  run(): Promise<void>;
  pause(): void;
  resume(): void;
  readonly paused: boolean;
  stop(): void;
  /**
   * 인식기가 지금까지 읽은 것을 잊는다: 연결은 두고, 다음 프레임부터 처음 보는 것처럼 다시 읽는다. 읽는 중이던 프레임에서
   * 옛 인식기가 내는 사건은 버린다. keep에 적은 id의 인식기는 그대로 둔다
   */
  forget(keep?: readonly string[]): void;
  readonly stats: PipelineStats;
}

/** 파이프라인마다 다른 프레임 흐름 이름(같은 분석기를 함께 써도 스크롤 기준이 섞이지 않게) */
let pipelineSeq = 0;

/**
 * 지금 자기 화면을 읽는 중인 파이프라인(흐름 이름 → 끝나면 풀리는 약속). 가져오기와 육성 도우미가 같은 화면을 함께 보면
 * 분석기(공용 Worker)를 번갈아 써서 읽는 쪽이 늦어진다(APK 118: 목록 한 프레임 사이에 다른 쪽이 6프레임, 약 1.5초)
 */
const reading = new Map<string, Promise<void>>();
/** 기다리는 상한: 읽는 쪽이 멈춰 버려도 다른 쪽이 영영 서지 않게 */
const YIELD_MAX_MS = 5000;

/** 다른 파이프라인이 읽고 있으면 끝날 때까지 기다린다. 멈추거나 상한이 지나면 바로 돌아온다 */
async function yieldToReaders(stream: string, signal: AbortSignal): Promise<void> {
  const others = [...reading].flatMap(([name, done]) => (name === stream ? [] : [done]));
  if (!others.length || signal.aborted) return;
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, YIELD_MAX_MS);
    signal.addEventListener('abort', finish);
    void Promise.all(others).then(finish);
  });
}

export function createCapturePipeline(o: PipelineOptions): CapturePipeline {
  const stream = `pipeline-${++pipelineSeq}`;
  const controller = new AbortController();
  const sampler = createSampler(o.source, o.sampler);
  let recognizers: ScreenRecognizer[] = o.registry.instantiate();
  const stats: PipelineStats = {
    sampler: sampler.stats,
    processed: 0,
    byKind: {},
    lastMs: 0,
    errors: 0,
  };
  let paused = false;
  /** 재개 뒤 다음 프레임 전에 스크롤 기준을 버린다(처리 중인 프레임은 건드리지 않음) */
  let resetPending = false;
  /** 녹화 영상·이미지는 멈춘 동안 다음 프레임을 당기지 않는다(건너뛰지 않게) */
  let wake: (() => void) | null = null;
  const holdsWhilePaused = o.source.kind === 'video' || o.source.kind === 'images';
  let lastKind: ScreenKind | null = null;
  let lastAt = 0;
  const forKind = (k: ScreenKind) => recognizers.filter((r) => r.kinds.includes(k));
  const ctx: RecognizerContext = {
    analyzer: o.analyzer,
    ocr: o.ocr ?? null,
    signal: controller.signal,
    options: o.recognizer ?? {},
    emit: (e) => o.onEvent(e),
  };

  /** 샘플러 프레임. 영상·이미지는 멈춘 동안 다음 프레임을 만들지 않는다 */
  const pausableFrames = (): AsyncIterable<Frame> => {
    const it = sampler.frames()[Symbol.asyncIterator]();
    return {
      [Symbol.asyncIterator]: () => ({
        async next() {
          while (paused && holdsWhilePaused && !controller.signal.aborted)
            await new Promise<void>((r) => (wake = r));
          wake = null;
          return it.next();
        },
        return: () => it.return?.() ?? Promise.resolve({ done: true as const, value: undefined }),
      }),
    };
  };

  /** 맡은 인식기를 차례로 부르고 사건을 넘긴다(인식기 하나가 실패해도 계속). 읽는 동안 다른 파이프라인에 알린다 */
  const recognize = async (frame: AnalyzedFrame) => {
    const mine = forKind(frame.info.kind);
    if (!mine.length) return;
    let finish = () => {};
    reading.set(stream, new Promise<void>((r) => (finish = r)));
    try {
      await runRecognizers(mine, frame);
    } finally {
      reading.delete(stream);
      finish();
    }
  };

  const runRecognizers = async (mine: readonly ScreenRecognizer[], frame: AnalyzedFrame) => {
    const sink = o.debug?.() ?? null;
    let lines = 0;
    const debug = (line: string) => {
      if (lines++ < DEBUG_LINES_PER_FRAME) sink?.(line);
    };
    for (const r of mine) {
      // 읽는 사이 잊은 인식기의 사건은 버린다(`forget`)
      const emit = (e: RecognitionEvent) => {
        if (recognizers.includes(r)) o.onEvent(e);
      };
      try {
        const events = await r.recognize(frame, { ...ctx, emit, ...(sink && { debug }) });
        for (const e of events) emit(e);
      } catch {
        if (controller.signal.aborted) break;
        stats.errors++;
      }
    }
    if (sink && lines > DEBUG_LINES_PER_FRAME)
      sink(`UmaCapture frame=${frame.index} more=${lines - DEBUG_LINES_PER_FRAME}`);
  };

  /** 프레임 하나: 미리보기 → 분석(판별·스크롤) → 인식 → 상태. 프레임 소유권은 분석기로 넘어간다 */
  const processFrame = async (frame: Frame) => {
    const { index, at } = frame;
    const started = performance.now();
    try {
      await o.beforeIngest?.(frame);
    } catch {
      /* 미리보기 실패는 무시 */
    }
    // 미리보기를 만드는 사이 끊거나 멈췄을 수 있다. 녹화 영상·이미지는 꺼낸 프레임을 건너뛰지 않는다
    if (controller.signal.aborted || (paused && !holdsWhilePaused)) {
      closeFrame(frame);
      return;
    }
    let info: FrameInfo;
    try {
      info = await o.analyzer.ingest(frame, {
        profiles: o.profiles,
        manualArea: o.manualArea?.() ?? null,
        diagnostics: o.diagnostics?.() ?? false,
        areaCandidates: o.areaCandidates?.() ?? [],
        occlusions: o.occlusions?.() ?? [],
        stream,
      });
    } catch {
      stats.errors++;
      closeFrame(frame);
      return;
    }
    lastAt = at;
    const kindChanged = info.kind !== lastKind;
    if (kindChanged) {
      o.onEvent({ type: 'screen', at, kind: info.kind, profileId: info.profileId });
      lastKind = info.kind;
    }
    await recognize({ index, at, info, kindChanged });
    o.analyzer.release(info.id);
    stats.processed++;
    stats.byKind[info.kind] = (stats.byKind[info.kind] ?? 0) + 1;
    stats.lastMs = performance.now() - started;
    o.onFrame?.(info, stats);
  };

  return {
    stats,
    get paused() {
      return paused;
    },
    pause() {
      paused = true;
    },
    resume() {
      if (!paused) return;
      paused = false;
      // 멈춘 사이 화면이 바뀌었을 수 있다: 다음 프레임 전에 스크롤 기준을 버린다
      resetPending = true;
      wake?.();
    },
    forget(keep = []) {
      const old = recognizers;
      recognizers = o.registry
        .instantiate()
        .map((r) => (keep.includes(r.id) && old.find((x) => x.id === r.id)) || r);
      // 다음 프레임은 처음 보는 화면처럼: 스크롤 기준도 버린다
      resetPending = true;
    },
    stop() {
      controller.abort();
      o.source.stop();
      wake?.();
    },
    async run() {
      o.analyzer.reset({ stream });
      const incoming = pausableFrames();
      try {
        for await (const frame of incoming) {
          if (controller.signal.aborted) {
            closeFrame(frame);
            break;
          }
          if (paused) {
            closeFrame(frame);
            continue;
          }
          if (resetPending) {
            resetPending = false;
            // 같은 소스: 위치 보정값은 남기고 스크롤 기준만 버린다
            o.analyzer.reset({ keepCalibration: true, stream });
            lastKind = null;
          }
          // 지금 화면을 다루지 않으면 읽는 쪽에 분석기를 양보한다(첫 프레임은 화면을 알아야 하니 바로 분석)
          if (lastKind !== null && !forKind(lastKind).length) {
            await yieldToReaders(stream, controller.signal);
            if (controller.signal.aborted) {
              closeFrame(frame);
              break;
            }
          }
          await processFrame(frame);
        }
      } finally {
        for (const r of recognizers) for (const e of r.finish?.(lastAt) ?? []) o.onEvent(e);
        // 이 흐름이 분석기(공용 Worker)에 남긴 스크롤 기준·프레임·보정값을 지운다(흐름 이름은 다시 쓰지 않는다)
        o.analyzer.reset({ stream });
      }
    },
  };
}
