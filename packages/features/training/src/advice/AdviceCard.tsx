import { HelpIcon, Icon } from '@uma/ui';
import { m } from '../messages.ts';
import type { AdviceView } from './view.ts';
import './advice.css';

/** 추천 행동(TRN-13): 할 일, 짧은 이유, ⓘ. 앱 창과 오버레이·버블이 같이 쓴다(값만 받아 그림). 없으면 자리도 없다 */
export function AdviceCard({ items }: { items: readonly AdviceView[] }) {
  if (!items.length) return null;
  return (
    <section aria-label={m.advice.title}>
      <ul class="training-advice">
        {items.map((a) => (
          <li key={a.kind}>
            <Icon name={a.icon} size={16} />
            <span class="training-advice__text">
              <strong>{a.title}</strong>
              <span class="uma-muted uma-num">{a.reason}</span>
            </span>
            <HelpIcon label={`${a.title}: ${m.advice.why}`}>{a.help}</HelpIcon>
          </li>
        ))}
      </ul>
    </section>
  );
}
