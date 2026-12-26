/** 권한·캡처 점검 화면 문구(docs/05 6장: 짧게, 버튼은 동사) */
export const M = {
  title: '폰 준비',
  required: '필수',
  recommended: '권장',
  trial: '시험',
  progress: (done: number, total: number) =>
    done === total ? `필수 ${total}개 모두 완료` : `필수 ${total}개 중 ${done}개 완료`,
  notifications: '알림',
  notificationsHelp: '화면을 읽는 동안 상시 알림이 떠 있어야 해요(안드로이드 규칙).',
  overlay: '다른 앱 위에 표시',
  overlayHelp: '게임 위에 버블과 패널을 띄워요. 설정에서 "인자 공방"을 허용하세요.',
  battery: '배터리 최적화 예외',
  batteryHelp: '육성 중 화면 읽기가 끊기지 않게 해요.',
  batterySamsung:
    '삼성: 설정 > 배터리 > 백그라운드 사용 한도 > 사용 안 함 앱에 "인자 공방" 추가. 절전 모드는 끄세요.',
  capture: '화면 캡처',
  captureHelp:
    '[시험]을 누르고 게임으로 가서 몇 초 뒤 돌아와 [확인]을 누르세요. 안드로이드가 캡처할 때마다 허락을 물어요.',
  bubble: '버블',
  bubbleHelp: '누르면 패널이 열려요. 길게 누르면 클릭 통과를 켜고 꺼요. 화면 아래로 끌면 닫혀요.',
  allow: '허용',
  allowed: '허용됨',
  test: '시험',
  check: '확인',
  captureRunning: '캡처 중',
  show: '버블 띄우기',
  hide: '버블 숨기기',
  openApp: '앱 열기',
  later: '나중에',
  appSettings: '앱 설정',
  denied: '거절됨',
  captureOk: (w: number, h: number, n: number, game?: { width: number; height: number }) =>
    game && (game.width !== w || game.height !== h)
      ? `정상 ${w}×${h} · 게임 ${game.width}×${game.height} · ${n}장`
      : `정상 ${w}×${h} · ${n}장`,
  captureBlack: (black: number, n: number) => `검은 화면 ${black}/${n}`,
  captureBlackHelp: '게임이 화면 캡처를 막는 듯해요.',
  captureNone: '프레임 없음',
  captureCanceled: '허락 안 함',
} as const;
