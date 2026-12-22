import { Collapsible } from '@uma/ui';
import { HelperTab } from './HelperTab.tsx';
import { HintsTab } from './HintsTab.tsx';
import { m } from './messages.ts';
import { isPastEvent } from './model.ts';
import { state } from './state.ts';

/** 지금 탭(B4): 지금 떠 있는 이벤트의 선택지 결과가 먼저, 그다음 받은 힌트. 지나간 이벤트는 접어 둔다 */
export function NowTab() {
  const s = state.value;
  const past = isPastEvent(s);
  return (
    <div class="training-stack">
      <section class="training-stack" aria-label={m.now.event}>
        <h2 class="uma-strong">{m.now.event}</h2>
        {s.current && !past ? <HelperTab /> : <p class="uma-muted">{m.helper.none}</p>}
        {s.current && past && (
          <Collapsible title={`${m.now.last}: ${s.current.title ?? '—'}`}>
            <HelperTab />
          </Collapsible>
        )}
      </section>
      <section class="training-stack" aria-label={m.now.hints}>
        <h2 class="uma-strong">{m.now.hints}</h2>
        <HintsTab />
      </section>
    </div>
  );
}
