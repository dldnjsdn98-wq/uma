/**
 * 이 기능의 화면 문구(docs/05 10장: 문구는 기능별 messages.ts에 모은다).
 * 규칙(docs/05 6장): 버튼은 동사 2~5자, 라벨은 명사·마침표 없음, 메시지는 한 줄,
 * 같은 동작은 같은 이름([저장] → "저장됨"), 가운뎃점 나열·화살표 금지.
 * 값이 들어가는 문구는 함수로 둔다.
 */
export const m = {
  title: '샘플 기능',
  add: '추가',
  added: '추가됨',
  tabs: { label: '샘플', store: '저장', intent: 'intent', components: '컴포넌트' },
  memo: {
    label: '메모',
    help: '새로고침해도 남아요(store: _example.memo, v2)',
    save: '저장',
    saved: '저장됨',
    saveFailed: '저장하지 못했어요. 다시 시도하세요',
    count: (n: number) => `저장 ${n}회`,
  },
  intent: { send: '_example.echo 보내기', greeting: '안녕' },
  components: {
    toast: '토스트',
    toastSample: '반영됨',
    errorToast: '오류 토스트',
    errorSample: '파일을 읽지 못했어요. 다시 고르세요',
    dialog: '대화상자',
    pickerLabel: '유형',
    tableCaption: '샘플 표',
    colName: '이름',
    colValue: '값',
    progress: '진행',
    outerTitle: '바깥 대화상자',
    outerBody: 'ESC는 맨 위 대화상자만 닫아요',
    openInner: '안쪽 열기',
    innerTitle: '안쪽 대화상자',
    confirm: '확인',
  },
  types: { speed: '스피드', stamina: '스태미나', power: '파워', guts: '근성', wit: '지능' },
} as const;
