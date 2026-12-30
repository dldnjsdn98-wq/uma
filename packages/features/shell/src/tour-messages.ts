/**
 * 첫 실행 둘러보기 문구(APP-05). docs/05 6장: 한 줄 제목 + 한두 줄 본문, 가운뎃점 나열·화살표 금지.
 * 흐름: 보유 → 목표 → 덱·가계도 → 육성.
 */
export const tourMessages = {
  dialogLabel: '둘러보기',
  steps: {
    collection: {
      title: '보유부터 등록해요',
      body: '가진 말과 서포트를 등록해 주세요. 게임 화면이나 사진으로 한 번에 가져올 수 있어요.',
    },
    goal: {
      title: '목표를 정해요',
      body: '나갈 레이스나 대회를 고르면, 필요한 스킬과 적성을 계산해요.',
    },
    plan: {
      title: '덱과 가계도를 설계해요',
      body: '목표와 보유를 바탕으로 인자작 덱과 가계도를 자동으로 짜 줘요.',
    },
    trainLive: {
      title: '육성을 도와요',
      body: '육성 중에는 게임 화면을 읽어 힌트와 남은 이벤트를 알려 줘요.',
    },
    trainWeb: {
      title: '결과를 정리해요',
      body: '육성이 끝나면 인자 평가와 스킬 구입장에서 개체를 비교해요.',
    },
  },
  labels: { skip: '건너뛰기', prev: '이전', next: '다음', done: '시작하기' },
  progress: (current: number, total: number) => `${current}단계, 전체 ${total}단계`,
  reopen: '다시 보기',
  settingsRow: '둘러보기',
  commandTitle: '둘러보기 다시 보기',
} as const;
