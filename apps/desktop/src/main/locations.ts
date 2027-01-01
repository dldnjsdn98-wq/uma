import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { AI_KEYS_FILE } from './ai/keys.ts';
import { CONFIG_FILE, type DesktopConfig } from './config.ts';

/**
 * 데이터 폴더 위치. 사용자가 고른 폴더는 다음 시작 때(Chromium이 저장소를 열기 전) 옮긴다.
 * 원래 폴더는 지우지 않는다(옮기다 실패해도 데이터가 남게).
 */

/** 앱 데이터 폴더 표식. 이 파일이 있는 폴더는 비어 있지 않아도 데이터 폴더로 고를 수 있다. */
export const DATA_MARKER = '.uma-gongbang-data';

/** 옮기는 중 표식. 복사가 끝까지 되면 지운다. 남아 있으면 반만 복사된 폴더다(실패했거나 도중에 꺼짐). */
const MOVING_MARKER = '.uma-gongbang-moving';

/** 옮길 때 빼는 것: 실행 중 잠금 파일, 설정·AI 키 파일(늘 기본 폴더에 있다), 표식(복사가 끝난 뒤에 남긴다) */
const SKIP = new Set([
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  CONFIG_FILE,
  AI_KEYS_FILE,
  `${AI_KEYS_FILE}.tmp`,
  DATA_MARKER,
  MOVING_MARKER,
]);

const inside = (parent: string, child: string) => {
  const r = relative(resolve(parent), resolve(child));
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
};

export type DataTargetCheck =
  'ok' | 'same' | 'nested' | 'incomplete' | 'not-empty' | 'unreadable' | 'not-absolute';

/** 새 데이터 폴더로 쓸 수 있는지. 비었거나 없는 폴더, 또는 예전에 쓰던 데이터 폴더만 된다. */
export function checkDataTarget(target: string, current: string): DataTargetCheck {
  if (!isAbsolute(target)) return 'not-absolute';
  if (resolve(target) === resolve(current)) return 'same';
  if (inside(current, target) || inside(target, current)) return 'nested';
  // existsSync는 권한이 없거나 링크가 깨졌을 때도 없다고 답한다. 정말 없을 때만 새로 만든다.
  try {
    lstatSync(target);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'ok' : 'unreadable';
  }
  let names: string[];
  try {
    if (!statSync(target).isDirectory()) return 'unreadable';
    names = readdirSync(target);
  } catch {
    // 권한이 없거나 깨진 링크다. 시작할 때 던지면 예약이 남아 켤 때마다 꺼진다.
    return 'unreadable';
  }
  if (names.includes(MOVING_MARKER)) return 'incomplete';
  if (names.includes(DATA_MARKER) || names.length === 0) return 'ok';
  return 'not-empty';
}

export interface MoveFailure {
  /** 옮기려던 폴더 */
  to: string;
  /** 앱이 복사하다 만 파일이 그 폴더에 남아 있는지 */
  leftover: boolean;
}

export interface ResolvedData {
  dataDir: string;
  /** 바뀐 설정(저장 필요 여부는 changed) */
  config: DesktopConfig;
  changed: boolean;
  /** 이번 시작에 옮긴 결과 */
  moved?: { from: string; to: string; copied: boolean };
  /** 옮기지 못한 이유(로그용) */
  error?: string;
  /** 옮기지 못해 원래 폴더를 계속 쓴다(화면에 알릴 것) */
  failed?: MoveFailure;
}

/** 시작 때 한 번: 옮길 폴더가 있으면 옮기고, 쓸 데이터 폴더를 정한다. */
export function resolveDataDir(baseDir: string, cfg: DesktopConfig): ResolvedData {
  const current = cfg.dataDir ?? baseDir;
  const pending = cfg.pendingDataDir;
  if (!pending) return { dataDir: current, config: cfg, changed: false };

  const next: DesktopConfig = { ...cfg };
  delete next.pendingDataDir;
  const failure = (): MoveFailure => ({
    to: pending,
    leftover: existsSync(join(pending, MOVING_MARKER)),
  });
  const check = checkDataTarget(pending, current);
  if (check !== 'ok') {
    return {
      dataDir: current,
      config: next,
      changed: true,
      ...(check === 'same'
        ? {}
        : { error: `데이터 폴더를 옮기지 못함(${check}): ${pending}`, failed: failure() }),
    };
  }
  try {
    const reuse = existsSync(join(pending, DATA_MARKER));
    if (!reuse) {
      mkdirSync(pending, { recursive: true });
      writeFileSync(join(pending, MOVING_MARKER), '');
      if (existsSync(current)) {
        cpSync(current, pending, {
          recursive: true,
          filter: (src) => !SKIP.has(basename(src)),
        });
      }
    }
    writeFileSync(join(pending, DATA_MARKER), '');
    if (!reuse) rmSync(join(pending, MOVING_MARKER));
    if (resolve(pending) === resolve(baseDir)) delete next.dataDir;
    else next.dataDir = pending;
    return {
      dataDir: pending,
      config: next,
      changed: true,
      moved: { from: current, to: pending, copied: !reuse },
    };
  } catch (e) {
    return {
      dataDir: current,
      config: next,
      changed: true,
      error: `데이터 폴더를 옮기지 못함: ${(e as Error).message}`,
      failed: failure(),
    };
  }
}

/**
 * 시작 때 쓸 데이터 폴더. 단일 인스턴스 잠금을 얻은 첫 인스턴스(primary)만 예약된 이동을 실행한다.
 * 두 번째 인스턴스는 곧 꺼지므로 아무것도 옮기거나 저장하지 않는다(열려 있는 프로필을 복사하지 않게).
 */
export function startupDataDir(
  baseDir: string,
  cfg: DesktopConfig,
  primary: boolean,
): ResolvedData {
  if (!primary) return { dataDir: cfg.dataDir ?? baseDir, config: cfg, changed: false };
  return resolveDataDir(baseDir, cfg);
}
