/** AI의 답 → 표시용 값(직렬화 가능). 앱 화면과 오버레이·버블이 같은 값을 쓴다. 키와 보낸 글은 넣지 않는다 */
import type { AiError } from '@uma/platform';
import { isAction, type TurnAction, type TurnPlan } from '@uma/domain/training-advice';
import type { AiAnswer } from '@uma/domain/training-ai';
import { STAT_KEYS } from '@uma/domain/training';
import { m } from '../messages.ts';

export type AskView =
  | { state: 'ready' | 'waiting' }
  /** 모델을 골라야 물을 수 있다 */
  | { state: 'model' }
  | { state: 'error'; error: AiError }
  | {
      state: 'done';
      title: string;
      /** 눌러 보지 않은 훈련을 골랐음 */
      unpressed?: true;
      /** 앱의 추천과 같음 */
      same?: true;
      /** 물은 뒤에 읽거나 고친 값이 있음: 다시 물을 수 있다 */
      changed?: true;
      reason?: string;
      alt?: string;
    };

function actionTitle(a: TurnAction): string {
  switch (a.kind) {
    case 'training':
      return m.ask.training(m.stats[STAT_KEYS.indexOf(a.stat)]!);
    case 'race':
      return a.race ? `${m.advice.race.title}: ${a.race.nameKo}` : m.advice.race.title;
    default:
      return m.advice[a.kind].title;
  }
}

export function answerView(
  answer: AiAnswer,
  appPick: TurnPlan['pick'] | undefined,
  changed: boolean,
): AskView {
  const { pick, alt, reason } = answer;
  return {
    state: 'done',
    title: actionTitle(pick),
    ...(pick.kind === 'training' && !pick.pressed ? { unpressed: true } : {}),
    ...(appPick && isAction(appPick, pick) ? { same: true } : {}),
    ...(changed ? { changed: true } : {}),
    ...(reason ? { reason } : {}),
    ...(alt ? { alt: actionTitle(alt) } : {}),
  };
}
