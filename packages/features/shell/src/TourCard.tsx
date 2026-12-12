import { useState } from 'preact/hooks';
import { Button, IconButton, ProgressBar } from '@uma/ui';
import { TOUR_STEPS, type TourStep } from './tour.ts';
import './tour.css';

/** 둘러보기 카드(모달이 아니다: 화면을 막지 않고 위에 한 장씩) */
export function TourCard({
  steps = TOUR_STEPS,
  onGo,
  onDone,
}: {
  steps?: readonly TourStep[];
  onGo: (route: string) => void;
  onDone: () => void;
}) {
  const [i, setI] = useState(0);
  const step = steps[i]!;
  const last = i === steps.length - 1;
  return (
    <section class="shell-tour uma-panel uma-panel--pad" aria-labelledby="shell-tour-title">
      <ProgressBar
        label="둘러보기"
        value={i + 1}
        max={steps.length}
        valueText={`${steps.length}장 중 ${i + 1}장`}
      />
      <div class="shell-tour__head">
        <h2 class="uma-section-title" id="shell-tour-title">
          {step.title}
        </h2>
        <IconButton icon="close" size="sm" label="둘러보기 닫기" onClick={onDone} />
      </div>
      <p class="shell-tour__body">{step.body}</p>
      <div class="shell-tour__foot">
        {step.action && (
          <Button size="sm" variant="ghost" onClick={() => onGo(step.action!.route)}>
            {step.action.label}
          </Button>
        )}
        <span class="shell-tour__spacer" />
        {i > 0 && (
          <Button size="sm" variant="secondary" onClick={() => setI(i - 1)}>
            이전 장
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={() => (last ? onDone() : setI(i + 1))}>
          {last ? '시작하기' : '다음 장'}
        </Button>
      </div>
    </section>
  );
}
