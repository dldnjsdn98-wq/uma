import { missedSkills } from '@uma/domain/training';
import { Collapsible } from '@uma/ui';
import { deckEvents } from './data.ts';
import { HelperTab } from './HelperTab.tsx';
import { HintsTab } from './HintsTab.tsx';
import { m } from './messages.ts';
import { isPastEvent } from './model.ts';
import { MissedSkills } from './PlannedMarks.tsx';
import { missedView } from './planned-view.ts';
import { state } from './state.ts';

/** 지금 탭(B4): 지금 떠 있는 이벤트의 선택지 결과가 먼저, 그다음 받은 힌트. 지나간 이벤트는 접어 둔다 */
export function NowTab() {
  const s = state.value;
  const past = isPastEvent(s);
  const d = deckEvents.value;
  const missed = d ? missedView(missedSkills(s, d.index)) : [];
  // 이벤트 자료로 만든 것이 화면에 있을 때만 출처를 적는다
  const usesData = !!s.current?.eventId || missed.length > 0;
  return (
    <div class="training-stack">
      <section class="training-stack" aria-label={m.now.event}>
        <h2 class="uma-heading">{m.now.event}</h2>
        {s.current && !past ? <HelperTab /> : <p class="uma-muted">{m.helper.none}</p>}
        {s.current && past && (
          <Collapsible title={`${m.now.last}: ${s.current.title ?? '—'}`}>
            <HelperTab />
          </Collapsible>
        )}
        {/* 접힌 지난 이벤트 밖에 둔다: 놓친 것은 바로 보여야 한다 */}
        <MissedSkills missed={missed} />
      </section>
      <section class="training-stack" aria-label={m.now.hints}>
        <h2 class="uma-heading">{m.now.hints}</h2>
        <HintsTab />
      </section>
      {usesData && d?.attribution && <p class="uma-muted">{d.attribution}</p>}
    </div>
  );
}
