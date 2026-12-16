import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveAppVersion } from './app-version.ts';

describe('앱 버전(한 곳에서 정함)', () => {
  it('릴리스 CI가 준 버전을 그대로(앞의 v는 뗀다)', () => {
    expect(resolveAppVersion({ env: { UMA_APP_VERSION: 'v1.2.3' } })).toBe('1.2.3');
    expect(resolveAppVersion({ env: { UMA_APP_VERSION: '1.2.3-beta.1' } })).toBe('1.2.3-beta.1');
  });
  it('버전 형식이 아니면 빌드를 멈춘다', () => {
    expect(() => resolveAppVersion({ env: { UMA_APP_VERSION: 'latest' } })).toThrow();
  });
  it('개발·PR 빌드는 루트 버전 + dev + 커밋', () => {
    expect(resolveAppVersion({ env: {}, rootVersion: '0.1.0', gitSha: () => 'abc1234' })).toBe(
      '0.1.0-dev+abc1234',
    );
    expect(resolveAppVersion({ env: {}, rootVersion: '0.1.0', gitSha: () => null })).toBe(
      '0.1.0-dev',
    );
  });
  it('루트 package.json에 제품 버전이 있고 0.0.0이 아니다', () => {
    const root = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    expect(root.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(root.version).not.toBe('0.0.0');
    expect(resolveAppVersion({ env: {} })).toMatch(new RegExp(`^${root.version}-dev`));
  });
});
