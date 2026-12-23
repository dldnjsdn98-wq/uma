import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME_ID, getTheme } from '@uma/ui';

/** 시작 화면 → WebView → 첫 화면의 바탕이 같아야 켤 때 번쩍이지 않는다 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const RES = '../android/app/src/main/res/';
const nativeBg = (dir: string) =>
  read(`${RES}${dir}/colors.xml`)
    .match(/name="app_background">(#\w+)</)?.[1]
    ?.toLowerCase();

describe('시작 화면 바탕색', () => {
  const theme = getTheme(DEFAULT_THEME_ID);

  it('네이티브 색이 기본 테마의 바탕과 같다(라이트·다크)', () => {
    expect(nativeBg('values')).toBe(theme.light.bg);
    expect(nativeBg('values-night')).toBe(theme.dark.bg);
  });

  it('index.html의 테마 전 바탕이 기본 테마와 같다(라이트·다크 차례)', () => {
    const colors = [...read('../index.html').matchAll(/--uma-bg:\s*(#\w+)/g)].map((m) => m[1]);
    expect(colors).toEqual([theme.light.bg, theme.dark.bg]);
  });
});
