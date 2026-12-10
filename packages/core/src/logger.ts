export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
let minLevel: LogLevel = 'info';

export function setLogLevel(level: LogLevel): void {
  minLevel = level;
}

/** 이름표가 붙은 로거. 화면·사진 내용은 로그에 남기지 않는다. */
export function createLogger(scope: string): Logger {
  const make =
    (level: LogLevel) =>
    (...args: unknown[]) => {
      if (ORDER[level] < ORDER[minLevel]) return;
      // eslint-disable-next-line no-console
      console[level](`[${scope}]`, ...args);
    };
  return { debug: make('debug'), info: make('info'), warn: make('warn'), error: make('error') };
}
