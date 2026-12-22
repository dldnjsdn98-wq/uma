import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { Icon } from './Icon.tsx';
import { isTopLayer } from './layers.ts';

export interface StepDialogStep {
  /** 단계 그림 대신 쓰는 아이콘 */
  icon?: IconName;
  /** 한 줄 제목(대화상자 이름이 된다) */
  title: string;
  /** 한두 줄 본문 */
  body: ComponentChildren;
}

export interface StepDialogLabels {
  skip: string;
  prev: string;
  next: string;
  done: string;
  /** 스크린리더용 단계 안내: (현재, 전체) → '2단계, 전체 4단계' */
  progress: (current: number, total: number) => string;
}

const DEFAULT_LABELS: StepDialogLabels = {
  skip: '건너뛰기',
  prev: '이전',
  next: '다음',
  done: '시작하기',
  progress: (c, t) => `${c}단계, 전체 ${t}단계`,
};

export interface StepDialogProps {
  open: boolean;
  steps: readonly StepDialogStep[];
  /** 닫힐 때: 'done'(마지막 단계까지 봄) 또는 'skip'(건너뛰기·Esc·닫기) */
  onClose: (reason: 'done' | 'skip') => void;
  labels?: Partial<StepDialogLabels>;
}

const TEXT_CONTROLS = 'input, textarea, select, [contenteditable]';

/**
 * 단계형 대화상자(첫 실행 둘러보기 등). 단계마다 아이콘·한 줄 제목·한두 줄 본문.
 * 키보드: Tab으로 버튼, Esc는 건너뛰기, ←·→로 이전·다음. 단계가 바뀌면 스크린리더에 알린다.
 * 폰 화면에서는 Dialog처럼 아래 시트로 보인다.
 */
export function StepDialog({ open, ...rest }: StepDialogProps) {
  // 열려 있을 때만 있는 컴포넌트에 단계를 둔다. 열 때마다 처음부터 시작하면서, 뜬 뒤에 하는 초기화가
  // 그사이 누른 방향키를 되돌리지 않는다
  return open && rest.steps.length > 0 ? <OpenStepDialog {...rest} /> : null;
}

function OpenStepDialog({ steps, onClose, labels }: Omit<StepDialogProps, 'open'>) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const [index, setIndex] = useState(0);
  const nextRef = useRef<HTMLButtonElement>(null);

  // 단계가 바뀌면 "다음" 버튼에 포커스를 둔다(이전 버튼이 사라져도 포커스를 잃지 않게)
  useEffect(() => {
    nextRef.current?.focus();
  }, [index]);

  const go = (d: 1 | -1) => setIndex((x) => Math.min(steps.length - 1, Math.max(0, x + d)));
  const goRef = useRef(go);
  goRef.current = go;

  // 방향키는 문서에서 듣는다: 본문이나 배경을 눌러 포커스가 버튼을 떠나도 옮길 수 있게.
  // 화면에 나오기 전에 붙여야 뜨자마자 누른 키도 듣는다
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as Element;
      // 위에 다른 대화상자나 명령 팔레트가 떠 있으면 그쪽 키다
      if (!isTopLayer(nextRef.current?.closest('[role="dialog"]'))) return;
      // 글자를 고치는 칸에서는 커서를 옮기는 키다
      if (!target.closest(TEXT_CONTROLS)) goRef.current(d);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const i = Math.min(index, steps.length - 1);
  const step = steps[i]!;
  const last = i === steps.length - 1;

  return (
    <Dialog
      open
      size="sm"
      title={step.title}
      closeOnBackdrop={false}
      onClose={() => onClose('skip')}
      initialFocus={nextRef as never}
      footer={
        <div class="uma-steps__footer">
          <Button variant="ghost" onClick={() => onClose('skip')}>
            {l.skip}
          </Button>
          <span class="uma-steps__spacer" />
          {i > 0 && <Button onClick={() => go(-1)}>{l.prev}</Button>}
          <button
            ref={nextRef}
            type="button"
            class="uma-btn uma-btn--primary"
            onClick={() => (last ? onClose('done') : go(1))}
          >
            {last ? l.done : l.next}
          </button>
        </div>
      }
    >
      <div class="uma-steps">
        {step.icon && (
          <div class="uma-steps__art" aria-hidden="true">
            <Icon name={step.icon} />
          </div>
        )}
        <div class="uma-steps__body">{step.body}</div>
        <div class="uma-steps__dots" aria-hidden="true">
          {steps.map((_, k) => (
            <span key={k} class={`uma-steps__dot${k === i ? ' uma-steps__dot--on' : ''}`} />
          ))}
        </div>
        <p class="uma-visually-hidden" aria-live="polite">
          {l.progress(i + 1, steps.length)}
        </p>
      </div>
    </Dialog>
  );
}
