import { expect, it } from 'vitest';
import config from '../capacitor.config.json';

// 키보드·시스템 막대 자리는 MainActivity.fitWebViewToSafeArea만 비운다. 켜 두면 키보드 높이만큼 두 번 줄어든다(D110)
it('Capacitor SystemBars가 여백을 따로 주지 않는다', () => {
  expect(config.plugins.SystemBars.insetsHandling).toBe('disable');
});

// 앱에 INTERNET 권한이 있으므로(T23), 화면 코드가 CSP를 거치지 않고 아무 주소로나 보낼 수 있는 내장 플러그인은 끈다
it('화면 코드가 네이티브로 HTTP 요청을 보낼 수 없다', () => {
  expect(config.plugins.CapacitorHttp).toEqual({ disabled: true });
  expect(config.plugins.CapacitorCookies).toEqual({ disabled: true });
  expect(config.server).not.toHaveProperty('allowNavigation');
  expect(config.server).not.toHaveProperty('url');
});

// 배포하는 APK는 개발용 빌드라, 켜 두면 Capacitor가 플러그인 호출 내용(API 키, 물어본 내용)을 logcat에 그대로 쓴다(T23)
it('Capacitor가 플러그인 호출 내용을 로그에 쓰지 않는다', () => {
  expect(config.loggingBehavior).toBe('none');
  expect(config.android).not.toHaveProperty('loggingBehavior');
});
