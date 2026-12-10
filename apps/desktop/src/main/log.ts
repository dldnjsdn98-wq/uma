import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 로컬 로그(충돌·업데이트·데이터 폴더 이동). 밖으로 보내지 않는다.
 * main.log가 maxBytes를 넘으면 main.old.log로 넘기고 새로 쓴다(최대 두 파일).
 */
export type LogLevel = 'info' | 'warn' | 'error';

const KST_MS = 9 * 60 * 60 * 1000;

/** `2026-12-10 14:03:05 KST [error] 메시지`(한 줄, 줄바꿈은 ⏎로) */
export function formatLogLine(level: LogLevel, message: string, now: Date = new Date()): string {
  const t = new Date(now.getTime() + KST_MS).toISOString().slice(0, 19).replace('T', ' ');
  return `${t} KST [${level}] ${message.replace(/\r?\n/g, ' ⏎ ')}`;
}

/** 오류를 로그 한 줄용 문자열로(스택은 앞 몇 줄만) */
export function describeError(e: unknown, stackLines = 6): string {
  if (e instanceof Error) {
    const stack = e.stack?.split('\n').slice(0, stackLines).join('\n');
    return stack ?? `${e.name}: ${e.message}`;
  }
  return String(e);
}

export interface Logger {
  readonly dir: string;
  write(level: LogLevel, message: string): void;
}

export function createLogger(dir: string, maxBytes = 1_000_000): Logger {
  const file = join(dir, 'main.log');
  const old = join(dir, 'main.old.log');
  return {
    dir,
    write(level, message) {
      try {
        mkdirSync(dir, { recursive: true });
        if (existsSync(file) && statSync(file).size > maxBytes) {
          rmSync(old, { force: true });
          renameSync(file, old);
        }
        appendFileSync(file, `${formatLogLine(level, message)}\n`, 'utf8');
      } catch {
        // 로그를 못 써도 앱은 계속 돈다.
      }
    },
  };
}
