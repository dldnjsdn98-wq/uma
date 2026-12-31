import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { parseBounds, type Bounds } from './overlay.ts';

/**
 * 데스크톱 설정 파일(main 전용). 렌더러 저장소(IndexedDB)보다 먼저 읽어야 하는 값만 둔다:
 * 데이터 폴더 위치는 Chromium이 저장소를 열기 전에 정해야 하고, 업데이트 채널은 main이 쓴다.
 * 파일은 데이터 폴더를 옮겨도 늘 기본 폴더(baseDir)에 있다.
 */
export type UpdateChannel = 'stable' | 'beta';

export interface DesktopConfig {
  updateChannel: UpdateChannel;
  /** 기본 폴더가 아닌 데이터 폴더(절대 경로) */
  dataDir?: string;
  /** 다음 시작 때 옮겨 갈 데이터 폴더 */
  pendingDataDir?: string;
  /** 자동 백업 폴더 */
  backupDir?: string;
  /** 게임 화면 인식(T04): 지난번에 고른 캡처 창 이름(다음 실행에 자동 선택) */
  captureWindow?: string;
  /** 게임 스크린샷 폴더(자동 가져오기, T10b) */
  screenshotsDir?: string;
  /** 스크린샷 자동 가져오기 기준 시각(ms). 이 시각 이후 수정된 파일만 가져온다 */
  screenshotsSince?: number;
  /** 오버레이 창(T15) 위치·크기 */
  overlayBounds?: Bounds;
}

export const CONFIG_FILE = 'desktop-config.json';
const DEFAULT_CONFIG: DesktopConfig = { updateChannel: 'stable' };

const absPath = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 && isAbsolute(v) ? v : undefined;

/** 모르는 값·잘못된 값은 버리고 기본값으로 채운다. */
export function parseConfig(raw: unknown): DesktopConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cfg: DesktopConfig = {
    updateChannel: o['updateChannel'] === 'beta' ? 'beta' : 'stable',
  };
  const dataDir = absPath(o['dataDir']);
  const pendingDataDir = absPath(o['pendingDataDir']);
  const backupDir = absPath(o['backupDir']);
  if (dataDir) cfg.dataDir = dataDir;
  if (pendingDataDir) cfg.pendingDataDir = pendingDataDir;
  if (backupDir) cfg.backupDir = backupDir;
  const captureWindow = o['captureWindow'];
  if (typeof captureWindow === 'string' && captureWindow.length > 0 && captureWindow.length <= 200)
    cfg.captureWindow = captureWindow;
  const screenshotsDir = absPath(o['screenshotsDir']);
  if (screenshotsDir) cfg.screenshotsDir = screenshotsDir;
  const since = o['screenshotsSince'];
  if (typeof since === 'number' && Number.isFinite(since) && since > 0)
    cfg.screenshotsSince = since;
  const overlayBounds = parseBounds(o['overlayBounds']);
  if (overlayBounds) cfg.overlayBounds = overlayBounds;
  return cfg;
}

export function loadConfig(file: string): DesktopConfig {
  if (!existsSync(file)) return { ...DEFAULT_CONFIG };
  try {
    return parseConfig(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/** 임시 파일에 쓰고 바꿔 끼운다(쓰다가 꺼져도 설정이 깨지지 않게). */
export function saveConfig(file: string, cfg: DesktopConfig): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  renameSync(tmp, file);
}

/** 실행 중 설정. 고치면 바로 파일에 쓴다. */
export interface ConfigStore {
  get(): DesktopConfig;
  /** patch는 복사본을 받는다(고쳐서 돌려줘도 된다) */
  update(patch: (c: DesktopConfig) => DesktopConfig): void;
}

export function createConfigStore(file: string, initial: DesktopConfig): ConfigStore {
  let config = initial;
  return {
    get: () => config,
    update(patch) {
      config = patch({ ...config });
      saveConfig(file, config);
    },
  };
}
