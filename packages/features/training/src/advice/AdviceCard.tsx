import { HelpIcon, Icon } from '@uma/ui';
import { m } from '../messages.ts';
import type { TrainingComparison } from '@uma/domain/training-advice';
import { CompareTable } from './CompareTable.tsx';
import type { AdviceView } from './view.ts';
import './advice.css';

interface AdviceCardProps {
  items: readonly AdviceView[];
  compare?: TrainingComparison | null | undefined;
}

/**
 * 추천 행동(TRN-13): 훈련 비교가 먼저, 그다음 할 일·짧은 이유·ⓘ. 제목은 부르는 쪽이 붙인다.
 * 앱 창과 오버레이·버블이 같이 쓴다(값만 받아 그림). 없으면 자리도 없다
 */
export function AdviceCard({ items, compare }: AdviceCardProps) {
  return (
    <>
      {compare && <CompareTable compare={compare} />}
      {items.length > 0 && <AdviceList items={items} />}
    </>
  );
}

function AdviceList({ items }: { items: readonly AdviceView[] }) {
  return (
    <ul class="training-advice" aria-label={m.advice.title}>
      {items.map((a) => (
        <li key={`${a.kind}:${a.title}`}>
          <Icon name={a.icon} size={16} />
          <span class="training-advice__text">
            <strong>{a.title}</strong>
            <span class="uma-muted uma-num">{a.reason}</span>
          </span>
          <HelpIcon label={`${a.title}: ${m.advice.why}`}>{a.help}</HelpIcon>
        </li>
      ))}
    </ul>
  );
}
