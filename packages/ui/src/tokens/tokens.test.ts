import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COLOR_TOKENS, DENSITY_TOKENS, SCALE_TOKENS, THEMES, themeToCss } from './index.ts';

const uiSrc = fileURLToPath(new URL('../', import.meta.url));
const shellSrc = fileURLToPath(new URL('../../../features/', import.meta.url));

/** 컴포넌트가 자기 요소에 직접 정하는 변수(테마 토큰 아님) */
const LOCAL_VARS = new Set([
  'card-size',
  'card-ratio',
  'ped-gap',
  'ped-width',
  'ped-color',
  'rail-width',
  'rail-color',
  // 표 가로 넘침 그림자를 덮는 면 색(면 위 표에서 바꾼다)
  'table-cover',
  // 크기를 정한 아이콘의 굵기 보정, 아래 붙은 버튼 띠의 높이(ActionBar가 잰다)
  'icon-scale',
  'action-bar-h',
  // 이미지 격자 칸 최소 폭
  'grid-col',
]);

function* files(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(css|tsx?)$/.test(e.name) && !e.name.endsWith('.test.ts')) yield p;
  }
}

describe('테마 토큰', () => {
  it('모든 테마가 모든 토큰을 채운다', () => {
    for (const t of THEMES) {
      for (const k of COLOR_TOKENS) {
        expect(t.light[k], `${t.id}.light.${k}`).toBeTruthy();
        expect(t.dark[k], `${t.id}.dark.${k}`).toBeTruthy();
      }
      for (const k of SCALE_TOKENS) expect(t.scale[k], `${t.id}.scale.${k}`).toBeTruthy();
      for (const k of DENSITY_TOKENS) expect(t.compact[k], `${t.id}.compact.${k}`).toBeTruthy();
    }
  });

  it('CSS에서 쓰는 var(--uma-*)는 모두 정의된 토큰이다', () => {
    const known = new Set<string>([...COLOR_TOKENS, ...SCALE_TOKENS, ...LOCAL_VARS]);
    const unknown: string[] = [];
    for (const dir of [uiSrc, shellSrc]) {
      for (const f of files(dir)) {
        for (const m of readFileSync(f, 'utf8').matchAll(/var\(--uma-([a-z0-9-]+)(\$\{)?/g)) {
          if (m[2]) continue; // 템플릿으로 만든 이름(--uma-radius-${…})
          if (!known.has(m[1]!)) unknown.push(`${f.replace(dir, '')}: --uma-${m[1]}`);
        }
      }
    }
    expect(unknown).toEqual([]);
  });

  it('원시 색 이름(brass 등)은 테마 파일 밖 CSS에 없다', () => {
    const raw = /--uma-(paper|ink|brass)\b|--uma-rail(?![a-z-])/;
    const offenders = [...files(uiSrc)].filter(
      (f) => !f.includes('/tokens/') && raw.test(readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('흐림을 못 쓰는 세 경우에 유리가 glass-solid로 바뀌고, 색 모드 규칙보다 뒤에 온다', () => {
    for (const t of THEMES) {
      const css = themeToCss(t);
      const solid = '--uma-glass:var(--uma-glass-solid)';
      const dark = css.lastIndexOf(":root[data-theme='dark']");
      for (const when of [
        '@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px)))',
        '@media (prefers-reduced-transparency:reduce)',
        ":root:root[data-glass='solid']",
      ]) {
        const at = css.indexOf(when);
        expect(at, `${t.id} ${when}`).toBeGreaterThan(dark);
        expect(css.slice(at, at + 260)).toContain(solid);
      }
    }
  });

  it('CSS로 바꾸면 라이트·다크·조밀이 모두 나온다', () => {
    const css = themeToCss(THEMES[0]!);
    expect(css).toContain('--uma-accent:');
    expect(css).toContain("[data-theme='dark']");
    expect(css).toContain("[data-density='compact']");
  });
});
