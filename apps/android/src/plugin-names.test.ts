/**
 * JS의 registerPlugin('이름')과 Kotlin의 @CapacitorPlugin(name = "이름")이 같은지 확인한다.
 * 이름이 다르면 네이티브 호출이 "not implemented"로 실패해 앱이 흰 화면에서 멈춘다(2026-12-11 실기기에서 발견).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const here = import.meta.dirname;
const javaRoot = join(here, '../android/app/src/main/java');

function kotlinFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? kotlinFiles(p) : p.endsWith('.kt') ? [p] : [];
  });
}

describe('Capacitor 플러그인 이름', () => {
  it('JS에서 부르는 이름은 모두 Kotlin 플러그인에 있다', () => {
    const js = readFileSync(join(here, 'native.ts'), 'utf8');
    const called = [...js.matchAll(/registerPlugin<[^>]+>\('([^']+)'\)/g)].map((m) => m[1]);
    const declared = kotlinFiles(javaRoot).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/@CapacitorPlugin\(\s*name\s*=\s*"([^"]+)"/g)].map(
        (m) => m[1],
      ),
    );
    expect(called.length).toBeGreaterThan(0);
    for (const name of called) expect(declared).toContain(name);
  });
});
