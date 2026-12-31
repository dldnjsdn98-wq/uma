import type { RunErrorCode } from './run-stitch.ts';

/** 화면 문구(한국어, docs/05 6장 해요체). 설명문 대신 짧은 라벨·툴팁 */
export const m = {
  title: '영수증 합치기',
  command: { open: '영수증 합치기 열기' },
  /** 맨 위 문장: 지금 할 일이나 결과(plan.ts) */
  now: {
    empty: '스크롤한 사진을\n한 장으로 합쳐요',
    one: '이어지는 사진을\n한 장 더 넣어 주세요',
    skipped: '두 장 이상 남겨야\n합칠 수 있어요',
    small: '목록 영역을\n조금 넓혀 주세요',
    ready: (n: number) => `사진 ${n}장을 합칠 차례예요`,
    running: '겹치는 곳을 찾고 있어요',
    failed: '아직 합치지 못했어요',
    changed: '영역이나 순서를 바꿨어요.',
    done: (n: number) => `사진 ${n}장을 한 장으로 합쳤어요`,
  },
  add: '사진 추가',
  run: '합치기',
  rerun: '다시 합치기',
  cancel: '취소',
  captureHelp:
    '같은 목록을 아래로 스크롤하며 찍은 사진을 넣어 주세요. 순서는 상관없어요. 앞 사진 아래쪽이 다음 사진 위쪽과 20~60% 겹치면 좋아요. 목록 크기와 화면 배율은 같아야 해요. Ctrl+V로도 넣을 수 있어요. 글자를 읽지 않고 그림만 비교하고, 사진은 기기 밖으로 나가지 않아요.',
  works: {
    label: '작업',
    linked: '다른 화면에서 받은 사진이에요',
    item: (n: number, at: string, linked: boolean, name?: string) =>
      `${name ? `평가 개체 ${name}` : linked ? '받은 사진' : '직접 넣은 사진'}, ${n}장, ${at}`,
    individual: (name: string) => `평가 개체: ${name}`,
    new: '새 작업',
    delete: '작업 삭제',
    deleteTitle: '이 작업을 지울까요?',
    deleteBody: (n: number) =>
      `사진 ${n}장과 합친 결과를 지워요. 되돌릴 수 없어요. 보관함 사진은 그대로 남아요.`,
    deleteConfirm: '작업 삭제',
    keep: '닫기',
    linkedHelp:
      '다른 화면에서 받은 작업이에요. 원본과 이어져 있어, 합친 뒤 [합친 사진 보내기]를 누르면 그 화면으로 돌아가요.',
  },
  mode: { label: '순서', auto: '자동', manual: '수동 보정' },
  modeHelp:
    '자동: 겹치는 내용으로 순서와 겹침을 찾아요. 수동 보정: 목록 순서대로 잇고, 이음매마다 겹침 높이를 직접 고쳐요.',
  list: '사진',
  photos: (n: number) => `사진 ${n}장`,
  photo: (i: number) => `사진 ${i}`,
  up: '앞으로',
  down: '뒤로',
  remove: '목록에서 빼기',
  skip: '제외',
  crop: {
    title: '목록 영역',
    /** 접힌 행의 값: 영역을 정한 사진 수 */
    value: (n: number, all: number) => (n === 0 ? '자르지 않음' : `${all}장 중 ${n}장 정함`),
    help: '고정 제목, 버튼, 캐릭터 정보는 잘라 내고 스크롤되는 목록만 남겨 주세요. 빨간 부분을 잘라 내요.',
    top: '위',
    bottom: '아래',
    left: '왼쪽',
    right: '오른쪽',
    presets: '모든 사진에 적용',
    factors: '계승 인자 목록',
    skills: '스킬 목록',
    presetHelp:
      '1080×2340 화면에 맞춘 영역이에요. 원본 상세 화면(초록 머리)은 넣을 때 스킬 목록 영역을 자동으로 적용해요.',
    tooSmall: '남는 영역이 너무 작아요',
  },
  seam: {
    label: (k: number) => `${k}–${k + 1} 겹침`,
    auto: '자동',
    autoReset: '자동으로 찾기',
    px: 'px',
    less: '겹침 줄이기',
    more: '겹침 늘리기',
    help: '아래 사진 목록 위쪽에서 잘라 낼 높이(원본 px)예요. 경계에 같은 줄이 두 번 나오면 늘리고, 줄이 빠지면 줄여 주세요.',
  },
  result: {
    title: '합친 사진',
    again: '다시 합치면 여기에 나와요',
    order: (seq: string, manual: boolean) => `${manual ? '수동 순서' : '자동 순서'}: ${seq}`,
    made: (px: number, w: number, h: number) =>
      `겹친 ${px.toLocaleString('ko-KR')}px를 빼고 ${w}×${h}px로 만들었어요.`,
    duplicates: (n: number) => `같은 사진 ${n}장은 뺐어요.`,
    check: '경계에 빠지거나 반복된 줄이 없는지 확인해 주세요. 위·아래 고정 화면은 한 번씩 남겨요.',
    alt: '합친 영수증',
    save: 'PNG 저장',
    saved: (name: string) => `${name}로 저장했어요`,
    saveFailed: 'PNG를 저장하지 못했어요. 다시 눌러 주세요',
    send: '합친 사진 보내기',
    back: '돌아가기',
    toFactors: '인자 평가로 보내기',
    sentFactors: '인자 평가로 보냈어요',
    sendFailed: '보내지 못했어요. 다시 눌러 주세요',
  },
  added: (n: number) => `${n}장 추가했어요`,
  rejected: (n: number) => `${n}장은 이미지가 아니거나 읽을 수 없어요`,
  tooLarge: (n: number) => `${n}장은 40MB를 넘어 넣지 않았어요`,
  duplicate: (n: number) => `${n}장은 이미 들어 있어요`,
  full: (n: number) => `작업에는 20장까지 넣을 수 있어 ${n}장은 넣지 않았어요`,
  addFailed: '사진을 넣지 못했어요. 저장 공간을 확인해 주세요',
  saveError: '작업을 저장하지 못했어요. 저장 공간을 확인해 주세요',
  receiveFailed: '받은 사진을 읽지 못했어요',
  received: (n: number) => `받은 사진 ${n}장으로 새 작업을 열었어요`,
  failedAt: (pair: string) => `확인할 사진: ${pair}`,
} as const;

/** 실패 사유와 할 일(엔진의 사유 코드 → 화면 말투) */
export const ERROR_MESSAGES: Record<RunErrorCode, string> = {
  'region-small': '목록 영역이 너무 작아요. 자르기를 줄여 주세요.',
  'width-small': '목록 너비가 너무 좁아요. 왼쪽·오른쪽 자르기를 줄여 주세요.',
  'too-few': '서로 다른 사진이 2장 이상 있어야 해요.',
  'too-many': '서로 다른 사진은 한 번에 10장까지 합칠 수 있어요.',
  'no-path':
    '모든 사진을 잇는 겹친 곳을 찾지 못했어요. 목록 영역과 빠진 사진이 있는지 확인해 주세요.',
  'multiple-paths': '순서가 여러 가지로 나와요. 수동 보정으로 순서를 정해 주세요.',
  reverse: '사진 순서가 반대인 것 같아요.',
  ambiguous: '비슷한 무늬가 반복돼 이을 곳을 정하지 못했어요.',
  'no-overlap': '겹치는 내용을 충분히 찾지 못했어요.',
  'refine-failed': '원본 크기에서 겹친 곳을 정하지 못했어요.',
  missing: '사진을 읽지 못했어요. 목록에서 빼고 다시 넣어 주세요.',
  stale: '합치는 동안 작업이 바뀌었어요. 다시 합쳐 주세요.',
  aborted: '합치기를 취소했어요.',
  failed: '합치지 못했어요. 다시 합쳐 주세요.',
};
