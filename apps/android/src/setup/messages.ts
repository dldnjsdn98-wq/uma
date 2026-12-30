/** 권한·캡처 점검 화면 문구(docs/05 6장: 짧게, 버튼은 동사) */
export const M = {
  /** 지금 할 일이나 결과를 말하는 제목. next = 남은 필수의 첫째, null이면 다 했다 */
  title: {
    loading: '폰을 준비해요',
    done: '준비를 마쳤어요',
    notifications: '먼저 알림을\n허용해 주세요',
    overlay: '버블을 띄울 수 있게\n허용해 주세요',
  },
  /** 큰 버튼: 제목이 말한 일을 바로 한다 */
  next: { notifications: '알림 허용하기', overlay: '버블 허용하기' },
  required: '필수',
  recommended: '권장',
  trial: '시험',
  progress: (done: number, total: number) =>
    done === total
      ? `필수 ${total}개를 모두 허용했어요`
      : `필수 ${total}개 중 ${done}개를 허용했어요`,
  notifications: '알림',
  notificationsUse: '화면을 읽는 동안 떠 있어요',
  notificationsHelp: '안드로이드는 화면을 읽는 앱이 알림을 늘 띄우게 해요. 여기서 멈출 수 있어요',
  overlay: '다른 앱 위에 표시',
  overlayUse: '게임 위에 버블을 띄워요',
  overlayHelp: '열리는 설정 화면에서 "인자 공방"을 찾아 허용해 주세요',
  battery: '배터리 최적화 예외',
  batteryUse: '화면 읽기가 덜 끊겨요',
  batteryHelp: '허용하지 않으면 안드로이드가 배터리를 아끼려고 화면 읽기를 멈출 수 있어요',
  batterySamsung:
    '삼성 폰은 설정 > 배터리 > 백그라운드 사용 한도 > 사용 안 함 앱에도 "인자 공방"을 넣고 절전 모드를 꺼 주세요',
  capture: '화면 캡처',
  captureUse: '게임 화면이 잘 보이는지 봐요',
  captureHelp:
    '[시험하기]를 누르고 게임에 몇 초 있다가 돌아와 [결과 보기]를 눌러 주세요. 안드로이드가 화면을 읽을 때마다 허용할지 물어요',
  bubble: '버블',
  bubbleUse: '누르면 패널이 열려요',
  bubbleHelp: '길게 누르면 클릭 통과를 켜고 꺼요. 화면 아래의 X로 끌면 닫아요',
  allow: '허용',
  allowed: '허용했어요',
  test: '시험하기',
  check: '결과 보기',
  captureRunning: '화면을 읽는 중',
  show: '버블 띄우기',
  hide: '버블 숨기기',
  openApp: '앱 열기',
  appSettings: '폰의 앱 설정 열기',
  captureOk: '잘 보여요',
  captureOkNote: (w: number, h: number, n: number, game?: { width: number; height: number }) =>
    game && (game.width !== w || game.height !== h)
      ? `${n}장 받았어요. 화면 ${w}×${h}, 게임 ${game.width}×${game.height}`
      : `${n}장 받았어요. 화면 ${w}×${h}`,
  captureBlack: '검게 보여요',
  captureBlackNote: (black: number, n: number) =>
    `${n}장 중 ${black}장이 검어요. 게임이 화면 캡처를 막는 듯해요`,
  captureNone: '화면을 못 받았어요',
  captureNoneNote: '게임에 몇 초 있다가 돌아와 주세요',
  captureCanceled: '허용하지 않았어요',
} as const;
