import { useMemo } from 'preact/hooks';
import { navigate } from '@uma/runtime';
import type { FactorReroll } from '@uma/schema/factors';
import { pickReroll, type FactorCatalog, type RerollPickInput } from '@uma/domain/factors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { Button, Icon, Panel } from '@uma/ui';
import { m } from '../messages.ts';
import { guideStatsFor } from '../state.ts';
import { rm } from './messages.ts';

interface View {
  title: string;
  text: string;
  more?: string | undefined;
  action?: { label: string; run: () => void };
}

/** 남길 회차 추천(FAC-11). 고르는 규칙은 @uma/domain/factors의 pickReroll */
export function PickPanel({
  reroll,
  required,
  catalog,
  onOpenRound,
  addRound,
}: {
  reroll: FactorReroll;
  required: RerollPickInput['required'];
  catalog: FactorCatalog;
  onOpenRound: (round: number) => void;
  addRound: { label: string; run: () => void };
}) {
  const profile = activeGoalProfile.value;
  const guideStats = guideStatsFor(profile);
  const pick = useMemo(
    () => pickReroll(reroll.rounds, { required, catalog, profile, guideStats }),
    [reroll, required, catalog, profile, guideStats],
  );
  const status = goalProfileStatus.value;
  // 목표를 계산하는 중에 다른 추천을 잠깐 보이지 않는다. 계산하지 못했고 조건도 없으면 견줄 것이 없다
  if (!profile && (status === 'loading' || (status === 'error' && !required.length))) return null;
  if (!reroll.rounds.length) return null;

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
