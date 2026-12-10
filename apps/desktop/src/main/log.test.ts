import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger, describeError, formatLogLine } from './log.ts';

let tmp = '';
afterEach(() => tmp && rmSync(tmp, { recursive: true, force: true }));

describe('로컬 로그', () => {
  it('KST 시각과 한 줄 형식', () => {
    expect(formatLogLine('error', 'a\nb', new Date('2026-12-10T15:30:00Z'))).toBe(
      '2026-12-11 00:30:00 KST [error] a ⏎ b',
    );
  });
  it('오류는 스택 앞부분만', () => {
    const e = new Error('boom');
    expect(describeError(e, 1)).toBe('Error: boom');
    expect(describeError('x')).toBe('x');
  });
  it('크기를 넘으면 old로 넘긴다', () => {
    tmp = mkdtempSync(join(tmpdir(), 'uma-log-'));
    const log = createLogger(tmp, 30);
    log.write('info', 'first line is long enough');
    log.write('info', 'second');
    log.write('warn', 'third');
    expect(readFileSync(join(tmp, 'main.old.log'), 'utf8')).toContain('second');
    expect(readFileSync(join(tmp, 'main.log'), 'utf8')).toContain('third');
    expect(existsSync(join(tmp, 'main.log'))).toBe(true);
  });
});
