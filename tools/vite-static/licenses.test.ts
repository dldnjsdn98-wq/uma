import { describe, expect, it } from 'vitest';
import { LICENSE_COLLECTIONS, packageOf, unlistedPackages } from './licenses.ts';

const pnpm = (pkg: string, file = 'index.js') =>
  `/repo/node_modules/.pnpm/${pkg.replace('/', '+')}@1.0.0/node_modules/${pkg}/${file}`;

describe('라이선스 모음 파일', () => {
  it('electron-updater와 함께 쓰는 15개의 이름·버전·저작권 표시·전문이 모두 있다', () => {
    const parts = LICENSE_COLLECTIONS[0]!
      .text()
      .split(/^={78}\n(?=\S+ \d)/m)
      .slice(1);
    expect(parts).toHaveLength(15);
    for (const p of parts) {
      const [title] = p.split('\n');
      expect(title).toMatch(/^[\w.-]+ \d+\.\d+\.\d+ \((MIT|ISC|BlueOak-1\.0\.0)\)$/);
      // Blue Oak은 저작권 줄 대신 전문이나 주소를 함께 주면 된다
      if (title!.includes('BlueOak')) expect(p, title).toContain('Blue Oak Model License');
      else expect(p, title).toMatch(/copyright/i);
      expect(p.length, title).toBeGreaterThan(600);
    }
  });
});

describe('묶음에 든 라이브러리 대조', () => {
  it('모듈 경로에서 패키지 이름을 읽는다', () => {
    expect(packageOf(pnpm('ms'))).toBe('ms');
    expect(packageOf(pnpm('@preact/signals', 'dist/a.mjs'))).toBe('@preact/signals');
    expect(packageOf('C:\\r\\node_modules\\.pnpm\\ms@2\\node_modules\\ms\\index.js')).toBe('ms');
    expect(packageOf('/repo/packages/ui/src/index.ts')).toBeNull();
    expect(packageOf('\0rolldown/runtime.js')).toBeNull();
  });

  it('목록에 없는 것만 한 번씩 이름순으로 알려 준다', () => {
    expect(
      unlistedPackages([
        pnpm('zod'),
        pnpm('@anthropic-ai/sdk'),
        pnpm('left-pad'),
        pnpm('left-pad', 'b.js'),
        pnpm('@x/a'),
        '/repo/packages/ui/src/index.ts',
      ]),
    ).toEqual(['@x/a', 'left-pad']);
  });
});
