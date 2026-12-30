/** AI에게 물어보기 문구(TRN-17). `m.ask`로 쓴다 */
import { be } from '../josa.ts';
import type { AiError, AiProvider } from '@uma/platform';

const n = (v: number) => v.toLocaleString('ko-KR');

export const ask = {
  open: 'AI 설정',
  title: 'AI에게 물어보기',
  button: 'AI에게 물어보기',
  again: '다시 묻기',
  waiting: 'AI의 답을 기다리는 중',
  badge: 'AI',
  same: '앱의 추천과 같아요',
  help: 'AI의 답은 틀릴 수 있어요',
  alt: (name: string) => `대안은 ${be(name)}`,
  unseen: '아직 안 눌러 본 훈련이에요',
  settings: 'AI 설정 열기',
  /** 묻기 전에 정할 것 */
  setup: {
    consent: 'AI 설정에서 보내는 내용을 확인해 주세요',
    model: 'AI 설정에서 모델을 골라 주세요',
    gone: '고른 모델을 이제 쓸 수 없어요. AI 설정에서 다시 골라 주세요',
  },
  error: {
    'no-key': 'API 키를 다시 넣어 주세요',
    'bad-key': 'API 키가 맞지 않아요. AI 설정에서 확인해 주세요',
    quota: '사용 한도나 요금 문제로 답을 받지 못했어요',
    offline: '인터넷에 연결되지 않았어요',
    timeout: '답이 늦어서 멈췄어요',
    refused: 'AI가 답하지 않았어요',
    'bad-output': '쓸 수 없는 답이 왔어요',
    server: 'AI 서버에서 오류가 났어요',
    busy: '앞의 질문이 끝나면 다시 눌러 주세요',
    cancelled: '질문을 멈췄어요',
  } satisfies Record<AiError, string>,
  provider: '제공자',
  providers: { claude: 'Claude', gemini: 'Gemini' } satisfies Record<AiProvider, string>,
  notice: {
    title: '보내는 내용',
    /** `askRequest`(`@uma/domain/training-ai`)가 보내는 것, docs/08과 같아야 한다 */
    sent: [
      '보내요',
      '이번 턴에 읽은 숫자와 게임 안의 이름, 목표 스탯, 못 받은 힌트, 육성 목적, 출주표, 앱의 추천과 이유. 직접 고친 기믹 이름은 적은 그대로',
    ],
    kept: ['안 보내요', '화면 사진, 닉네임, 트레이너 ID, 보유 목록'],
    to: '받는 곳',
    hosts: {
      claude: 'Anthropic (api.anthropic.com)',
      gemini: 'Google (generativelanguage.googleapis.com)',
    } satisfies Record<AiProvider, string>,
    when: ['언제', '[AI에게 물어보기]를 누를 때만. 모델 목록을 받을 때는 키만 보내요'],
    cost: ['요금', '내 API 계정으로 나가요'],
    extra: {
      claude: [],
      gemini: [
        ['무료 구간', '보낸 내용이 Google의 서비스 개선에 쓰일 수 있어요'],
        ['나이', '만 18세 이상만 쓸 수 있어요'],
      ],
    } satisfies Record<AiProvider, string[][]>,
    agree: '확인했고 동의해요',
  },
  key: 'API 키',
  keyHelp: '이 기기에 암호화해 저장하고 다시 보여 주지 않아요. 백업에도 넣지 않아요',
  keySaved: '키가 저장되어 있어요',
  keySave: '저장',
  keyClear: '키 지우기',
  keyError: {
    'no-secure-storage': '이 기기에서는 키를 안전하게 저장할 수 없어요',
    'bad-format': 'API 키로 쓸 수 없는 글자가 있어요',
    failed: '저장하지 못했어요',
  },
  clearFailed: '키를 지우지 못했어요',
  model: '모델',
  modelPick: '모델 고르기',
  modelLoad: '목록 불러오기',
  modelNone: '쓸 수 있는 모델이 없어요',
  usage: '이번 육성',
  asks: (v: number) => `${n(v)}번 물음`,
  tokens: (input: number, cached: number, output: number) =>
    `보낸 토큰 ${n(input)}${cached ? `(캐시 ${n(cached)})` : ''} · 받은 토큰 ${n(output)}`,
} as const;
