/** 앱 화면 CSP. 웹판에는 CSP가 없어, 여기서 빠진 출처는 웹 테스트로 드러나지 않는다 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const directives = (file: string) => {
  const html = readFileSync(join(import.meta.dirname, '..', file), 'utf8');
  const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)![1]!;
  return new Map(
    csp.split(';').map((d) => {
      const [name, ...sources] = d.trim().split(/\s+/);
      return [name!, sources] as const;
    }),
  );
};

describe('CSP', () => {
  it('앱 화면: 고른 녹화 영상(blob: 주소의 <video>)을 읽을 수 있다', () => {
    expect(directives('index.html').get('media-src')).toEqual(["'self'", 'blob:']);
  });

  it.each(['index.html', 'overlay.html'])('%s: 스크립트와 연결은 번들 안에서만', (file) => {
    const d = directives(file);
    expect(d.get('default-src')).toEqual(["'self'"]);
    expect(d.get('script-src')).toEqual(["'self'"]);
    expect(d.get('connect-src')).toEqual(["'self'"]);
  });
});
