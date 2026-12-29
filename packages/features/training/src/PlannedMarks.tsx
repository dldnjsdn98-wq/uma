/** 덱에서 정한 선택지(TRN-11)와 추천 선택지(TRN-15) 표시. 앱의 이벤트 선택지, 데스크톱 오버레이, 안드로이드 버블이 함께 쓴다 */
import { Badge } from '@uma/ui';
import { m } from './messages.ts';
import type { MissedView, PlannedView } from './planned-view.ts';

/** 정한 선택지: 목표 스킬(별)과 다른 아이콘과 글자로 구분하고, 얻는 스킬을 붙인다 */
export function PlannedMark({ planned }: { planned: PlannedView }) {
  return (
    <span class="training-planned">
      <Badge tone="ok" icon="deck">
        {m.planned.mark}
      </Badge>
      <PlannedSkills planned={planned} />
    </span>
  );
}

/** 정한 선택지로 얻는 스킬 */
export function PlannedSkills({ planned }: { planned: PlannedView }) {
  return (
    <>
      <span class="uma-strong">{planned.skills.join(', ') || m.planned.chain}</span>
      {planned.branched && <span class="uma-muted">{m.planned.branched}</span>}
    </>
  );
}

/** 추천 선택지(TRN-15)와 이유. 덱에서 정한 선택지가 있는 이벤트에는 나오지 않는다 */
export function ChoiceMark({ reason }: { reason: string }) {
  return (
    <span class="training-planned">
      <Badge tone="accent">{m.choice.mark}</Badge>
      <span>{reason}</span>
    </span>
  );
}

/** 견줬지만 추천이 없는 까닭(TRN-15) */
export const NoChoice = ({ text }: { text: string }) => (
  <span class="uma-muted">
    {m.choice.none.title}: {text}
  </span>
);

/** 놓친 스킬(앱의 지금 탭). 오버레이는 제목이 있는 구역에 `MissedList`를 넣는다 */
export function MissedSkills({ missed }: { missed: readonly MissedView[] }) {
  if (!missed.length) return null;
  return (
    <section aria-label={m.planned.missed}>
      <MissedList missed={missed} />
    </section>
  );
}

/** 놓친 스킬과 남은 기회. 힌트를 못 읽었을 뿐일 수 있으면 '확인 필요'로 적는다 */
export function MissedList({ missed }: { missed: readonly MissedView[] }) {
  return (
    <ul class="training-rows">
      {missed.map((x) => (
        <li key={x.name} class="training-row">
          <Badge tone="warn" icon="warning">
            {x.sure ? m.planned.missed : m.planned.maybeMissed}
          </Badge>
          <span class="uma-strong">{x.name}</span>
          <span class="uma-muted">
            {x.left.length ? m.planned.left(x.left) : m.planned.noneLeft}
          </span>
        </li>
      ))}
    </ul>
  );
}
