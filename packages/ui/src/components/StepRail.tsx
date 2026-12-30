import { Icon } from './Icon.tsx';

export interface RailStep {
  label: string;
  /** done: 마침, now: 지금 할 차례(하나만), todo: 아직 */
  state: 'done' | 'now' | 'todo';
}

export interface StepRailProps {
  /** 스크린리더용 이름: '준비 단계' */
  label: string;
  /** 3~5단계 */
  steps: readonly RailStep[];
}

const STATE_TEXT = { done: '마침', now: '지금 할 차례', todo: '아직' } as const;

/**
 * 준비 단계 레일(홈): 코스 레일처럼 한 줄 위에 단계를 놓고, 마친 곳까지 색을 채운다.
 * 보여 주기만 한다. 할 일은 아래 주요 버튼이 맡는다.
 */
export function StepRail({ label, steps }: StepRailProps) {
  return (
    <ol class="uma-step-rail" aria-label={label}>
      {steps.map((s) => (
        <li
          key={s.label}
          class={`uma-step-rail__step uma-step-rail__step--${s.state}`}
          aria-current={s.state === 'now' ? 'step' : undefined}
        >
          <span class="uma-step-rail__mark" aria-hidden="true">
            {s.state === 'done' && <Icon name="check" />}
          </span>
          <span class="uma-step-rail__label">{s.label}</span>
          <span class="uma-visually-hidden">, {STATE_TEXT[s.state]}</span>
        </li>
      ))}
    </ol>
  );
}
