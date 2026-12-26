/** AI의 답 → 표시용 값(직렬화 가능). 앱 화면과 오버레이·버블이 같은 값을 쓴다 */
import { isAction, type TurnAction, type TurnPlan } from '@uma/domain/training-advice';
import { actionName, type AiAnswer } from '@uma/domain/training-ai';
import type { AiError } from '@uma/platform';
import { m } from '../messages.ts';

export type AskView =
  | { state: 'ask' | 'waiting' }
  /** 묻기 전에 설정에서 정할 것이 있음 */
  | { state: 'setup'; text: string }
  /** settings = 설정에서 고칠 수 있음 */
  | { state: 'error'; text: string; settings?: true }
  | {
      state: 'answer';
      title: string;
      /** 앱의 추천과 같음 */
      same: boolean;
      /** 안 눌러 본 훈련 */
      scope?: string;
      reason: string | null;
      alt: string | null;
      /** 물은 뒤 값이 달라져 다시 물을 수 있음('ask'), 다시 묻고 기다리는 중('waiting') */
      again?: 'ask' | 'waiting';
      /** 다시 묻기가 실패한 이유. 앞의 답은 그대로 둔다 */
      failed?: string;
    };

/** 화면에 쓰는 이름. 보내는 글에만 필요한 설명('안 눌러 봄', '출주표에 넣음')은 뺀다 */
const nameOf = (a: TurnAction) =>
  actionName(
    a.kind === 'training'
      ? { ...a, pressed: true }
      : a.kind === 'race'
        ? { ...a, entry: false }
        : a,
  );

export function answerView(
  { pick, alt, reason }: AiAnswer,
  plan: Pick<TurnPlan, 'pick'> | null,
  { again, failed }: { again?: 'ask' | 'waiting' | undefined; failed?: AiError | undefined },
): AskView {
  return {
    state: 'answer',
    title: nameOf(pick),
    same: !!plan?.pick && isAction(plan.pick, pick),
    ...(pick.kind === 'training' && !pick.pressed ? { scope: m.ask.unseen } : {}),
    reason,
    alt: alt && nameOf(alt),
    ...(again ? { again } : {}),
    ...(again === 'ask' && failed ? { failed: m.ask.error[failed] } : {}),
  };
}

export const errorView = (error: AiError): AskView => ({
  state: 'error',
  text: m.ask.error[error],
  ...(error === 'no-key' || error === 'bad-key' ? { settings: true as const } : {}),
});
