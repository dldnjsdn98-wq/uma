/**
 * 안드로이드 FrameSource(T19). 네이티브 ScreenCapturePlugin(MediaProjection)이 축소·인코딩한 프레임을
 * 당겨 오는 방식으로 받는다: 소비자가 다음 프레임을 요청할 때만 `nextFrame`을 부르고,
 * 네이티브 쪽이 이미 화면 변화가 없으면 건너뛴다(초당 1~3장). 프레임은 메모리에서만 다루고 저장·전송하지 않는다.
 *
 * Capacitor에 의존하지 않도록 네이티브 다리는 `AndroidFramePort`로 받는다(@uma/platform의 android 구현이 만든다).
 */
import { base64ToBytes } from '@uma/core';
import type { Frame, FrameBitmap, FrameSource, NormRect, RgbaPixels } from '@uma/schema/capture';
import { endedEmitter } from './sources.ts';

/** 네이티브가 보내는 인코딩된 프레임 하나 */
export interface AndroidEncodedFrame {
  /** 캡처 세션 안 순번(1부터 증가, 건너뛴 프레임은 번호가 비지 않는다) */
  seq: number;
  /** 캡처 시작부터 지난 시간(ms) */
  at: number;
  width: number;
  height: number;
  /** 'image/jpeg' | 'image/png' | 'image/webp' */
  mime: string;
  /** base64 문자열 또는 바이트 */
  data: string | Uint8Array;
  /**
   * 네이티브가 잘라 낸 게임 영역(원본 프레임 좌표: 상태 표시줄·내비게이션 바·레터박스를 뺀 곳).
   * 있으면 width·height는 잘린 크기다. 자르지 않았으면 없다
   */
  area?: { x: number; y: number; width: number; height: number };
  fullWidth?: number;
  fullHeight?: number;
  /** 게임 영역을 그렇게 정한 이유(진단용, 예: "위 40(막대 40)" = 상태 표시줄로 보고 40줄 걷음) */
  areaNote?: string;
  /**
   * 영역 후보(이 프레임 픽셀 좌표). 기본: 상태 표시줄·컷아웃 아래 안전 영역(WindowInsets top).
   * 선택: 넓은 화면(폴드 펼침)의 가운데 9:16 기둥(start 옵션 areaCandidates)
   */
  candidates?: { x: number; y: number; width: number; height: number }[];
  /** 지금까지 알림 겹침으로 네이티브가 보내지 않은 프레임 수(진단용) */
  held?: number;
  /** 찍을 때 우리 앱이 화면 앞에 있었는지(`Frame.appInFront`) */
  appInFront?: boolean;
  /** 이 프레임에 찍힌 우리 오버레이(버블·패널) 사각형(이 프레임 픽셀 좌표). 전체 화면 공유일 때만 온다 */
  occlusions?: { x: number; y: number; width: number; height: number }[];
}

/** 마지막 프레임의 게임 영역(진단용) */
export interface AndroidGameArea {
  x: number;
  y: number;
  width: number;
  height: number;
  fullWidth: number;
  fullHeight: number;
  /** 자른 이유(검정 = 레터박스, 막대 = 시스템 막대 두께 안에서 걷음) */
  note?: string;
  /** 알림 겹침으로 보내지 않은 프레임 수(0이면 없음) */
  held?: number;
  /** 네이티브 프레임 번호(올린 순번). 받음과 차이가 크게 벌어지면 JS 처리가 밀린 것 */
  seq?: number;
  /** 이 소스가 지금까지 받아 간 프레임 수 */
  received?: number;
  /** 이 프레임에서 우리 오버레이가 가린 사각형 수(전체 화면 공유, 0이면 없음) */
  occluded?: number;
}

/** 안드로이드 FrameSource: FrameSource + 마지막 프레임의 게임 영역(진단용 읽기 전용) */
export interface AndroidFrameSource extends FrameSource {
  gameArea(): AndroidGameArea | null;
  /**
   * 마지막 프레임의 영역 후보(프레임 정규화 [x, y, w, h]). 캡처 파이프라인 옵션 `areaCandidates`(T04)에 그대로 넘긴다:
   * 파이프라인이 자기 후보(자동 자르기·전체)와 같은 판정 점수로 겨뤄 고른다. 없으면 빈 배열
   */
  areaCandidates(): NormRect[];
  /**
   * 마지막 프레임에 찍힌 우리 오버레이(버블·패널) 사각형(프레임 정규화 [x, y, w, h]). 전체 화면 공유일 때만 차고,
   * 단일 앱 공유면 빈 배열. 파이프라인(T04)이 이 안의 탐침·영역을 판정에서 뺀다
   */
  occlusions(): NormRect[];
}

/** 픽셀 사각형 → 프레임 정규화 [x, y, w, h](0~1로 자름) */
export function normalizeRect(
  r: { x: number; y: number; width: number; height: number },
  frameW: number,
  frameH: number,
): NormRect {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  return [c(r.x / frameW), c(r.y / frameH), c(r.width / frameW), c(r.height / frameH)];
}

/** 프레임이 알려 준 게임 영역 요약. received는 이 프레임까지 받은 수 */
function gameAreaOf(f: AndroidEncodedFrame, received: number): AndroidGameArea {
  const { x, y, width, height } = f.area ?? { x: 0, y: 0, width: f.width, height: f.height };
  return {
    x,
    y,
    width,
    height,
    fullWidth: f.fullWidth ?? f.width,
    fullHeight: f.fullHeight ?? f.height,
    ...(f.areaNote ? { note: f.areaNote } : {}),
    ...(f.held ? { held: f.held } : {}),
    seq: f.seq,
    received,
    ...(f.occlusions?.length ? { occluded: f.occlusions.length } : {}),
  };
}

export type AndroidEndReason = 'stopped' | 'ended' | 'error';

/** 네이티브 캡처 다리(최소 모양) */
export interface AndroidFramePort {
  /** afterSeq보다 새 프레임을 timeoutMs까지 기다린다. 시간이 지나면 null, 세션이 끝났으면 null + onEnded */
  nextFrame(req: { afterSeq: number; timeoutMs: number }): Promise<AndroidEncodedFrame | null>;
  /** 비슷한 프레임 거르기를 ms 동안 멈춘다. 지원하지 않으면 아무 일도 하지 않는다 */
  passSimilar?(ms: number): Promise<void> | void;
  /** 캡처 세션을 끝낸다(포그라운드 서비스 종료) */
  stop(): Promise<void> | void;
  /** 네이티브가 스스로 끝냈을 때(사용자가 알림에서 중지·다른 앱이 캡처를 가져감·오류) */
  onEnded?(cb: (reason: AndroidEndReason) => void): () => void;
}

export interface AndroidFrameSourceOptions {
  label?: string;
  /** nextFrame 한 번에 기다리는 시간(기본 1500ms) */
  timeoutMs?: number;
  /** 인코딩된 그림 → 프레임 그림. 기본: createImageBitmap(Blob) */
  decode?: (bytes: Uint8Array, mime: string) => Promise<FrameBitmap | RgbaPixels>;
}

const defaultDecode = (bytes: Uint8Array, mime: string): Promise<FrameBitmap> =>
  createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }));

export function androidFrameSource(
  port: AndroidFramePort,
  opts: AndroidFrameSourceOptions = {},
): AndroidFrameSource {
  const timeoutMs = opts.timeoutMs ?? 1500;
  const decode = opts.decode ?? defaultDecode;
  const ended = endedEmitter();
  let done: AndroidEndReason | null = null;
  const finish = (reason: AndroidEndReason) => {
    if (done) return;
    done = reason;
    ended.fire(reason);
  };
  const offNative = port.onEnded?.((r) => finish(r));
  let lastArea: AndroidGameArea | null = null;
  let lastCandidates: NormRect[] = [];
  let lastOcclusions: NormRect[] = [];

  return {
    kind: 'android',
    label: opts.label ?? '폰 화면',
    async *frames() {
      let afterSeq = 0;
      let index = 0;
      while (!done) {
        let f: AndroidEncodedFrame | null;
        try {
          f = await port.nextFrame({ afterSeq, timeoutMs });
        } catch {
          finish('error');
          break;
        }
        if (done) break;
        if (!f || f.seq <= afterSeq) continue;
        afterSeq = f.seq;
        const { width, height } = f;
        lastArea = gameAreaOf(f, index + 1);
        lastCandidates = (f.candidates ?? []).map((c) => normalizeRect(c, width, height));
        lastOcclusions = (f.occlusions ?? []).map((c) => normalizeRect(c, width, height));
        let pixels: FrameBitmap | RgbaPixels;
        try {
          const bytes = typeof f.data === 'string' ? base64ToBytes(f.data) : f.data;
          pixels = await decode(bytes, f.mime);
        } catch {
          continue; // 깨진 프레임은 건너뛴다
        }
        if (done) {
          if ('close' in pixels) pixels.close();
          break;
        }
        yield {
          index: index++,
          at: f.at,
          width: pixels.width,
          height: pixels.height,
          pixels,
          ...(f.appInFront !== undefined && { appInFront: f.appInFront }),
        } satisfies Frame;
      }
      offNative?.();
    },
    stop() {
      if (done) return;
      finish('stopped');
      offNative?.();
      void Promise.resolve(port.stop()).catch(() => undefined);
    },
    passSimilar(ms) {
      if (!done) void Promise.resolve(port.passSimilar?.(ms)).catch(() => undefined);
    },
    onEnded(cb) {
      if (!done) return ended.on(cb);
      // 구독하기 전에 이미 끝났다: 받는 쪽이 끝난 연결을 살아 있다고 보지 않게 알린다(D87)
      const reason = done;
      let off = false;
      queueMicrotask(() => {
        if (!off) cb(reason);
      });
      return () => {
        off = true;
      };
    },
    gameArea: () => lastArea,
    areaCandidates: () => lastCandidates,
    occlusions: () => lastOcclusions,
  };
}
