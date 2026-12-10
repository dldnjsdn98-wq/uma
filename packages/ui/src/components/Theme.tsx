import { createContext, type ComponentChildren } from 'preact';
import { useContext, useLayoutEffect } from 'preact/hooks';
import { applyTheme, type Density, type ThemeMode } from '../tokens.ts';

const DensityContext = createContext<Density>('comfortable');

/** 지금 영역의 밀도(기본·조밀). 표·목록이 행 높이를 고를 때 쓴다. */
export function useDensity(): Density {
  return useContext(DensityContext);
}

export interface ThemeProviderProps {
  /** 앱 전체 테마(html data-theme). 생략하면 바꾸지 않는다 */
  theme?: ThemeMode;
  density?: Density;
  children: ComponentChildren;
}

/**
 * 테마·밀도를 정한다. 셸이 앱 루트에 두고(설정 값), 표가 많은 화면은 안쪽에서
 * `<ThemeProvider density="compact">`로 그 영역만 조밀하게 바꾼다.
 */
export function ThemeProvider({ theme, density = 'comfortable', children }: ThemeProviderProps) {
  useLayoutEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  return (
    <DensityContext.Provider value={density}>
      <div data-density={density} style={{ display: 'contents' }}>
        {children}
      </div>
    </DensityContext.Provider>
  );
}
