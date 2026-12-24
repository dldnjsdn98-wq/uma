import { HelpIcon, Icon } from '@uma/ui';
import { m } from '../messages.ts';
import { STAT_KEYS } from '@uma/domain/training';
import type { ScenarioPlan, TrainingComparison } from '@uma/domain/training-advice';
import { CompareTable } from './CompareTable.tsx';
import type { AdviceView } from './view.ts';
import './advice.css';

interface AdviceCardProps {
  items: readonly AdviceView[];
  compare?: TrainingComparison | null | undefined;
  scenario?: ScenarioPlan | null | undefined;
}

/**
 * 추천 행동(TRN-13): 훈련 비교가 먼저, 시나리오 값, 그다음 할 일·짧은 이유·ⓘ. 제목은 부르는 쪽이 붙인다.
 * 앱 창과 오버레이·버블이 같이 쓴다(값만 받아 그림). 없으면 자리도 없다
 */
export function AdviceCard({ items, compare, scenario }: AdviceCardProps) {
  return (
    <>
      {compare && <CompareTable compare={compare} />}
      {scenario && <Scenario plan={scenario} />}
      {items.length > 0 && <AdviceList items={items} />}
    </>
  );
}

/** 시나리오 값(3단계). 읽은 그대로이고 권하지 않는다 */
function Scenario({ plan: { gains, done, evalTurns } }: { plan: ScenarioPlan }) {
  const t = m.advice.island;
  const parts = [
    ...(gains.length
      ? [
          t.gains(
            gains.map((g) =>
              t.gain(m.statsShort[STAT_KEYS.indexOf(g.stat)]!, g.gain, g.left, g.goal),
            ),
          ),
        ]
      : []),
    ...(done ? [t.done] : []),
    ...(evalTurns != null ? [t.evalTurns(evalTurns)] : []),
  ];
  return <p class="training-scenario uma-muted uma-num">{parts.join(' · ')}</p>;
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
