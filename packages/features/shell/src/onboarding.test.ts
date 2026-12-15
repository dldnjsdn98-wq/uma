import { describe, expect, it } from 'vitest';
import { shouldAutoShowTour, TOUR_VERSION, onboardingStore } from './onboarding.ts';
import { tourSteps } from './Tour.tsx';
import { shellActionSource } from './commands.ts';

describe('첫 실행 둘러보기(APP-05)', () => {
  const fresh = onboardingStore.defaults();

  it('처음이면 띄우고, 본 판이면 띄우지 않는다', () => {
    expect(shouldAutoShowTour(fresh, false)).toBe(true);
    expect(shouldAutoShowTour({ ...fresh, tourVersion: TOUR_VERSION }, false)).toBe(false);
  });
  it('둘러보기 판이 오르면 다시 띄운다', () => {
    expect(shouldAutoShowTour({ ...fresh, tourVersion: TOUR_VERSION - 1 }, false)).toBe(true);
  });
  it('자동화 브라우저에서는 저절로 띄우지 않는다', () => {
    expect(shouldAutoShowTour(fresh, true)).toBe(false);
  });

  it('보유 → 목표 → 덱·가계도 → 육성 4단계, 기기에 따라 마지막 단계가 다르다', () => {
    const live = tourSteps(true);
    const web = tourSteps(false);
    expect(live).toHaveLength(4);
    expect(live.map((s) => s.icon)).toEqual(['users', 'target', 'tree', 'activity']);
    expect(web[3]!.title).not.toBe(live[3]!.title);
    for (const s of live.concat(web)) {
      // docs/05 6장: 가운뎃점 나열·화살표 금지, 본문은 짧게
      expect(`${s.title}${String(s.body)}`).not.toMatch(/·|→/);
      expect(String(s.body).length).toBeLessThanOrEqual(60);
    }
  });

  it('명령 팔레트에서 "둘러보기"로 다시 연다', async () => {
    let opened = 0;
    const src = shellActionSource({
      toggleTheme: () => {},
      toggleDensity: () => {},
      toggleSidebar: () => {},
      openTour: () => void opened++,
    });
    const [cmd] = await src('둘러보기');
    expect(cmd?.id).toBe('shell:tour');
    await cmd!.run();
    expect(opened).toBe(1);
  });
});
