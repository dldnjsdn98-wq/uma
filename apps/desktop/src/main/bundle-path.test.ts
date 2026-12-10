import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_ORIGIN,
  isInternalTextDocument,
  isSameOrigin,
  resolveBundlePath,
} from './bundle-path.ts';

const root = join('/opt', 'app', 'renderer');

describe('app:// 자원 경로', () => {
  it('루트는 index.html, 하위 경로는 파일로', () => {
    expect(resolveBundlePath(root, `${APP_ORIGIN}/`)).toBe(join(root, 'index.html'));
    expect(resolveBundlePath(root, APP_ORIGIN)).toBe(join(root, 'index.html'));
    expect(resolveBundlePath(root, `${APP_ORIGIN}/data/cards.json?v=1#x`)).toBe(
      join(root, 'data', 'cards.json'),
    );
    expect(resolveBundlePath(root, `${APP_ORIGIN}/assets/%ED%95%9C.webp`)).toBe(
      join(root, 'assets', '한.webp'),
    );
  });
  it('root 밖·다른 호스트·다른 scheme은 거부', () => {
    // URL 파서가 ..·%2e%2e를 먼저 접으므로 root 안에 머문다
    expect(resolveBundlePath(root, `${APP_ORIGIN}/../secret`)).toBe(join(root, 'secret'));
    expect(resolveBundlePath(root, `${APP_ORIGIN}/%2e%2e/%2e%2e/etc/passwd`)).toBe(
      join(root, 'etc', 'passwd'),
    );
    expect(resolveBundlePath(root, `${APP_ORIGIN}/data/..%2f..%2f..%2fx`)).toBeNull();
    expect(resolveBundlePath(root, `${APP_ORIGIN}/a%00b`)).toBeNull();
    expect(resolveBundlePath(root, `${APP_ORIGIN}/%E0%A4%A`)).toBeNull();
    expect(resolveBundlePath(root, 'app://other/index.html')).toBeNull();
    expect(resolveBundlePath(root, 'file:///etc/passwd')).toBeNull();
    expect(resolveBundlePath(root, 'not a url')).toBeNull();
  });
});

describe('앱 안에서 여는 문서', () => {
  it('같은 origin의 .txt만', () => {
    expect(isInternalTextDocument(`${APP_ORIGIN}/assets/SUIT-LICENSE-a1.txt`, APP_ORIGIN)).toBe(
      true,
    );
    expect(
      isInternalTextDocument('http://localhost:5173/x/LICENSE.txt', 'http://localhost:5173/'),
    ).toBe(true);
    expect(isInternalTextDocument(`${APP_ORIGIN}/index.html`, APP_ORIGIN)).toBe(false);
    expect(isInternalTextDocument('https://example.com/LICENSE.txt', APP_ORIGIN)).toBe(false);
    expect(isInternalTextDocument('garbage', APP_ORIGIN)).toBe(false);
    expect(isInternalTextDocument('other://x/LICENSE.txt', APP_ORIGIN)).toBe(false);
    expect(isInternalTextDocument('file:///etc/LICENSE.txt', APP_ORIGIN)).toBe(false);
  });
  it('비표준 scheme도 scheme·host로 비교한다', () => {
    expect(isSameOrigin(`${APP_ORIGIN}/index.html#/x`, APP_ORIGIN)).toBe(true);
    expect(isSameOrigin('app://evil/index.html', APP_ORIGIN)).toBe(false);
    expect(isSameOrigin('foo://bundle/index.html', APP_ORIGIN)).toBe(false);
    expect(isSameOrigin('http://localhost:5173/a', 'http://localhost:5174')).toBe(false);
  });
});
