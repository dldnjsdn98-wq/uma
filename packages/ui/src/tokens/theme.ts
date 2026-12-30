import type { ColorToken, DensityToken, ScaleToken } from './names.ts';

/**
 * 테마 = 토큰 값 묶음. 라이트·다크 색 두 벌 + 크기·글꼴 + 조밀 밀도 값.
 * 새 테마는 themes/<id>.ts에 defineTheme으로 만들고 themes/index.ts의 THEMES에 넣는다.
 */
export interface ThemeDefinition {
  /** 설정에 저장되는 id: 'racecourse' */
  id: string;
  /** 설정 화면에 보일 이름 */
  name: string;
  light: Record<ColorToken, string>;
  dark: Record<ColorToken, string>;
  scale: Record<ScaleToken, string>;
  compact: Record<DensityToken, string>;
}

/** 타입 검사용 항등 함수(빠진 토큰이 있으면 컴파일 오류) */
export function defineTheme(theme: ThemeDefinition): ThemeDefinition {
  return theme;
}

const block = (selector: string, vars: Record<string, string>) =>
  `${selector}{${Object.entries(vars)
    .map(([k, v]) => `--uma-${k}:${v};`)
    .join('')}}`;

/**
 * 테마 → CSS 문자열. 색 모드(system/light/dark)는 <html data-theme>,
 * 밀도는 data-density="compact"로 고른다.
 */
export function themeToCss(t: ThemeDefinition): string {
  return [
    block(':root', { ...t.scale, ...t.light }),
    ':root{color-scheme:light}',
    `@media (prefers-color-scheme: dark){${block(":root:not([data-theme='light'])", t.dark)}:root:not([data-theme='light']){color-scheme:dark}}`,
    block(":root[data-theme='dark']", t.dark),
    ":root[data-theme='dark']{color-scheme:dark}",
    block("[data-density='compact']", t.compact),
  ].join('\n');
}

const STYLE_ID = 'uma-theme';

/** 테마를 문서에 적용한다(<style id="uma-theme">를 만들거나 바꾼다). 앱 시작 때·설정 변경 때 부른다. */
export function installTheme(t: ThemeDefinition, doc: Document = document): void {
  let el = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.prepend(el);
  }
  el.textContent = themeToCss(t);
  doc.documentElement.dataset.uiTheme = t.id;
}
