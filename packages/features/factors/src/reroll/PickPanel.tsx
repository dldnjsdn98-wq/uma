import { navigate } from '@uma/runtime';
import type { RerollPick } from '@uma/domain/factors';
import { Button, Icon, Panel } from '@uma/ui';
import { m } from '../messages.ts';
import { rm } from './messages.ts';

interface View {
  title: string;
  text: string;
  more?: string | undefined;
  action?: { label: string; run: () => void };
}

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
  const view = ((): View => {
    switch (pick.kind) {
      case 'none':
        if (pick.why === 'one-round')
          return { title: rm.pick.none, text: rm.pick.oneRound, action: addRound };
        if (pick.why === 'incomplete')
          return {
            title: rm.pick.none,
            text: rm.pick.incomplete,
            action: openRound(pick.skipped[0]!),
          };
        return { title: rm.pick.none, text: rm.pick.noBasis, action: setGoal };
      case 'pick':
        return {
          title: rm.pick.title(pick.round),
          text: rm.pick.reasons(pick.reasons, pick.versus),
          more:
            (pick.alternative &&
              rm.pick.alternative(
                pick.alternative.round,
                rm.pick.reasons(pick.alternative.reasons, null),
              )) ||
            undefined,
        };
      case 'close':
        return {
          title: rm.pick.close(pick.rounds),
          text: pick.by === 'score' ? rm.pick.closeScore : rm.pick.closeRequired,
          ...(pick.by === 'required' ? { action: setGoal } : {}),
        };
      case 'unsure':
        return {
          title: rm.pick.leading(pick.rounds),
          text: rm.pick.check(pick.checks),
          action: openRound(pick.checks[0]!.round),
        };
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
          {pick.kind !== 'none' && pick.skipped.length > 0 && (
            <span class="uma-muted">{rm.pick.skipped(pick.skipped)}</span>
          )}
        </div>
        {view.action && (
          <Button size="sm" onClick={view.action.run}>
            {view.action.label}
          </Button>
        )}
      </section>
    </Panel>
  );
}
