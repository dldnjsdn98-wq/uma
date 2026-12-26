/** AI에게 물어보기 문구(TRN-17). `m.ask`로 쓴다 */
import type { AiError, AiProvider } from '@uma/platform';

const n = (v: number) => v.toLocaleString('ko-KR');

/** 동의에 적는 이름. to = 보내는 곳 */
const providers: Record<AiProvider, { name: string; to: string; terms: string[] }> = {
  claude: { name: 'Claude', to: 'Anthropic(api.anthropic.com)', terms: [] },
  gemini: {
    name: 'Gemini',
    to: 'Google(generativelanguage.googleapis.com)',
    terms: [
      '무료 구간에서는 보낸 내용이 서비스 개선에 쓰일 수 있어요',
      '만 18세 이상만 쓸 수 있어요',
    ],
  },
};

export const ask = {
  badge: 'AI',
  action: 'AI에게 물어보기',
  again: '다시 물어보기',
  waiting: 'AI의 답을 기다리는 중',
  same: '같은 추천',
  alt: (title: string) => `대안: ${title}`,
  unpressed: '안 눌러 봄',
  help: 'AI의 답은 틀릴 수 있어요. 보낸 값에 없는 숫자나 확률을 말한 이유는 보이지 않아요',
  helpLabel: 'AI의 답 도움말',
  training: (stat: string) => `${stat} 훈련`,
  /** 모델을 고르지 않았거나 고른 모델이 목록에서 사라짐 */
  model: 'AI 설정에서 모델을 골라 주세요',
  errors: {
    'no-key': '저장된 키를 읽지 못했어요. AI 설정에서 다시 넣어 주세요',
    'bad-key': '키가 맞지 않거나 권한이 없어요. AI 설정에서 확인해 주세요',
    quota: '요금이나 한도 때문에 답을 받지 못했어요',
    offline: '인터넷에 연결하지 못했어요',
    timeout: '답이 늦어져서 멈췄어요',
    refused: 'AI가 답하지 않았어요',
    'bad-output': 'AI의 답이 형식에 맞지 않아 쓰지 않았어요',
    server: 'AI 서버에 문제가 있어요. 잠시 뒤에 다시 물어보세요',
    busy: '앞의 질문이 아직 끝나지 않았어요',
    cancelled: '질문을 멈췄어요',
  } satisfies Record<AiError, string>,
  settings: {
    open: 'AI 설정',
    title: 'AI에게 물어보기',
    provider: '제공자',
    providerNone: '제공자 고르기',
    providers,
    consentTitle: '키를 넣기 전에',
    /** 동의에 꼭 필요한 문장만(지시서 T23의 4번) */
    consent: (p: AiProvider) => [
      `육성 상황은 [AI에게 물어보기]를 누를 때만 ${providers[p].to}로 보내요`,
      '키는 물을 때와 모델 목록을 받을 때 같은 곳에만 보내요',
      '보내는 것: 이번 턴에 읽은 값, 목표 스탯, 못 받은 힌트, 출주표, 육성마와 서포트 이름, 시나리오 공략 이름, 앱의 추천',
      '직접 고친 기믹 이름은 적은 그대로 나가요',
      '화면 사진, 닉네임, 보유 목록은 보내지 않아요',
      '요금은 내 계정으로 나가요',
      ...providers[p].terms,
    ],
    agree: '이 내용에 동의해요',
    key: 'API 키',
    keyHelp: '이 기기에만 암호화해 두고 백업에는 넣지 않아요',
    save: '키 저장',
    saved: '키 저장됨',
    clear: '키 지우기',
    clearFailed: '키를 지우지 못했어요',
    keyErrors: {
      'no-secure-storage': '이 기기에서는 키를 암호화할 수 없어 저장하지 않았어요',
      'bad-format': '키로 쓸 수 없는 글자가 있어요',
      failed: '키를 저장하지 못했어요',
    },
    model: '모델',
    modelNone: '모델 고르기',
    modelLoading: '모델을 불러오는 중',
    modelGone: '고른 모델을 더는 쓸 수 없어요',
    modelEmpty: '이 키로 쓸 수 있는 모델이 없어요',
    retry: '다시 시도',
    usage: '이번 육성에서',
    asks: '물은 횟수',
    input: '보낸 토큰',
    cached: (v: number) => `캐시 ${n(v)}`,
    output: '받은 토큰',
    count: n,
  },
};
