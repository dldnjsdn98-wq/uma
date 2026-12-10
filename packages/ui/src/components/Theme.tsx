import { createContext, type ComponentChildren } from 'preact';
import { useContext, useLayoutEffect } from 'preact/hooks';
import {
  applyColorMode,
  getTheme,
  installTheme,
  type ColorMode,
  type Density,
  type ThemeDefinition,
} from '../tokens/index.ts';

const DensityContext = createContext<Density>('comfortable');

/** 지금 영역의 밀도(기본·조밀). 표·목록이 행 높이를 고를 때 쓴다. */
export function useDensity(): Density {
  return useContext(DensityContext);
}

export interface ThemeProviderProps {
  /** 테마(토큰 묶음) 또는 그 id. 생략하면 바꾸지 않는다(앱 루트에서만 준다) */
  theme?: ThemeDefinition | string;
  /** 색 모드(<html data-theme>). 생략하면 바꾸지 않는다 */
  mode?: ColorMode;
  density?: Density;
  children: ComponentChildren;
}

/**
 * 테마·색 모드·밀도를 정한다. 셸이 앱 루트에 두고(설정 값),
 * 표가 많은 화면은 안쪽에서 `<ThemeProvider density="compact">`로 그 영역만 조밀하게 바꾼다.
 */
export function ThemeProvider({
  theme,
  mode,
  density = 'comfortable',
  children,
}: ThemeProviderProps) {
  const themeDef = typeof theme === 'string' ? getTheme(theme) : theme;
  useLayoutEffect(() => {
    if (themeDef) installTheme(themeDef);
  }, [themeDef?.id]);
  useLayoutEffect(() => {
    if (mode) applyColorMode(mode);
  }, [mode]);
  return (
    <DensityContext.Provider value={density}>
      <div data-density={density} style={{ display: 'contents' }}>
        {children}
      </div>
    </DensityContext.Provider>
  );
}
