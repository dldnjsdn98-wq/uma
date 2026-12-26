import type { ComponentChildren } from 'preact';
import { Badge, HelpIcon, Icon } from '@uma/ui';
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
  /** 앱의 추천 바로 아래에 둘 것(AI에게 물어보기, TRN-17) */
  ask?: ComponentChildren;
}

/**
 * 추천 행동(TRN-13): 이번 턴의 추천과 대안, 훈련 비교, 시나리오 값, 알림 순서. 제목은 부르는 쪽이 붙인다.
 * 앱 창과 오버레이·버블이 같이 쓴다(값만 받아 그림). 없으면 자리도 없다
 */
export function AdviceCard({ items, compare, scenario, ask }: AdviceCardProps) {
  const turn = items.filter((a) => a.role || a.first);
  const notes = items.filter((a) => !turn.includes(a));
  return (
    <>
      {turn.length > 0 && <AdviceList items={turn} />}
      {ask}
      {compare && <CompareTable compare={compare} />}
      {scenario && <Scenario plan={scenario} />}
      {notes.length > 0 && <AdviceList items={notes} />}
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
        <li key={`${a.role ?? ''}:${a.kind}:${a.title}`}>
          {a.role ? (
            <Badge tone={a.role === 'pick' ? 'accent' : 'neutral'}>{m.advice[a.role]}</Badge>
          ) : (
            <Icon name={a.icon} size={16} />
          )}
          <span class="training-advice__text">
            <strong>{a.title}</strong>
            {a.scope && <span class="uma-muted uma-num">{a.scope}</span>}
            <span class={`training-advice__reason uma-num${a.role ? '' : ' uma-muted'}`}>
              {a.reason}
            </span>
          </span>
          <HelpIcon label={`${a.title}: ${m.advice.why}`}>{a.help}</HelpIcon>
        </li>
      ))}
    </ul>
  );
}
