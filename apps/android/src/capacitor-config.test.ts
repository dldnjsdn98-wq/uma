import { expect, it } from 'vitest';
import config from '../capacitor.config.json';

// 키보드·시스템 막대 자리는 MainActivity.fitWebViewToSafeArea만 비운다. 켜 두면 키보드 높이만큼 두 번 줄어든다(D110)
it('Capacitor SystemBars가 여백을 따로 주지 않는다', () => {
  expect(config.plugins.SystemBars.insetsHandling).toBe('disable');
});
