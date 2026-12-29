import { navigate } from '@uma/runtime';
import type { RerollPick } from '@uma/domain/factors';
import { Button, Icon, Panel } from '@uma/ui';
import { m } from '../messages.ts';
import { rm } from './messages.ts';
import { pickText } from './pick-text.ts';

/** 남길 회차 추천(FAC-11). 고르는 규칙은 @uma/domain/factors의 pickReroll */
export function PickPanel({
  pick,
  onOpenRound,
  addRound,
}: {
  pick: RerollPick;
  onOpenRound: (round: number) => void;
  addRound: { label: string; run: () => void };
}) {
  const setGoal = { label: m.setGoal, run: () => navigate('/goal') };
  const openRound = (round: number) => ({
    label: rm.pick.open(round),
    run: () => onOpenRound(round),
  });
  const view = pickText(pick);
  const action = (() => {
    switch (pick.kind) {
      case 'none':
        if (pick.why === 'one-round') return addRound;
        return pick.why === 'incomplete' ? openRound(pick.skipped[0]!) : setGoal;
      case 'close':
        return pick.by === 'required' ? setGoal : null;
      case 'unsure':
        return openRound(pick.checks[0]!.round);
      case 'pick':
        return null;
    }
  })();

  return (
    <Panel>
      <section class="factors-row factors-row--spread" aria-label={rm.pick.label}>
        <div class="factors-pick">
          <strong class="factors-row">
            <Icon name="star" />
            {view.title}
          </strong>
          <span>{view.text}</span>
          {view.more && <span class="uma-muted">{view.more}</span>}
          {view.passed && <span class="uma-muted">{view.passed}</span>}
          {pick.kind !== 'none' && view.note && <span class="uma-muted">{view.note}</span>}
        </div>
        {action && (
          <Button size="sm" onClick={action.run}>
            {action.label}
          </Button>
        )}
      </section>
    </Panel>
  );
}
