import type { ThemeDefinition } from '../theme.ts';
import { racecourse } from './racecourse.ts';

/** 설정에서 고를 수 있는 테마. 새 테마는 파일을 만들고 여기에 넣는다. */
export const THEMES: readonly ThemeDefinition[] = [racecourse];
export const DEFAULT_THEME_ID = racecourse.id;

export function getTheme(id: string | null | undefined): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? racecourse;
}

export { racecourse };
