import { Badge, HelpIcon, Icon } from '@uma/ui';
import { m } from '../messages.ts';
import { STAT_KEYS } from '@uma/domain/training';
import {
  islandLeft,
  type ScenarioPlan,
  type TrainingComparison,
} from '@uma/domain/training-advice';
import { CompareTable } from './CompareTable.tsx';
import type { AdviceView } from './view.ts';
import './advice.css';

interface AdviceCardProps {
  items: readonly AdviceView[];
  compare?: TrainingComparison | null | undefined;
  scenario?: ScenarioPlan | null | undefined;
}

/**
 * 추천 행동(TRN-13): 이번 턴의 추천과 대안, 훈련 비교, 시나리오 값, 알림 순서. 제목은 부르는 쪽이 붙인다.
 * 앱 창과 오버레이·버블이 같이 쓴다(값만 받아 그림). 없으면 자리도 없다
 */
export function AdviceCard({ items, compare, scenario }: AdviceCardProps) {
  const turn = items.filter((a) => a.role || a.first);
  const notes = items.filter((a) => !turn.includes(a));
  return (
    <>
      {turn.length > 0 && <AdviceList items={turn} />}
      {compare && <CompareTable compare={compare} />}
      {scenario && <ScenarioLine plan={scenario} />}
      {notes.length > 0 && <AdviceList items={notes} />}
    </>
  );
}

/** 시나리오 값(3단계). 읽은 값이고 권하지 않는다. 계획을 채웠으면 오르는 양은 볼 일이 없다 */
export function ScenarioLine({ plan: { gains, done, evalTurns } }: { plan: ScenarioPlan }) {
  const t = m.advice.island;
  const now = done ? null : islandLeft(gains);
  // 지금 남은 양을 앞에 한 번 적었으면 훈련마다는 이번에 닿는지만 적는다
  const list = gains.map((g) =>
    t.gain(
      m.statsShort[STAT_KEYS.indexOf(g.stat)]!,
      g.gain,
      now && g.left !== 0 ? null : g.left,
      g.goal,
    ),
  );
  const main = done
    ? t.done
    : now
      ? t.left(now.goal, now.pt, list)
      : list.length
        ? t.gains(list)
        : null;
  const parts = [main, evalTurns != null ? t.evalTurns(evalTurns) : null].filter((x) => x);
  return <p class="training-scenario uma-muted uma-num">{parts.join(now ? '. ' : ', ')}</p>;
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
