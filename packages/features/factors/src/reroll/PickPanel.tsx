import { navigate } from '@uma/runtime';
import type { RerollPick } from '@uma/domain/factors';
import { Button, PageHeader } from '@uma/ui';
import { m } from '../messages.ts';
import { rm } from './messages.ts';
import { pickText } from './pick-text.ts';

interface Action {
  label: string;
  run: () => void;
  disabled?: boolean;
}

/** 남길 회차 추천(FAC-11): 결과 한 문장 → 까닭 → 대안 → 큰 버튼. 고르는 규칙은 @uma/domain/factors의 pickReroll */
export function PickPanel({
  pick,
  onOpenRound,
  addRound,
}: {
  pick: RerollPick;
  onOpenRound: (round: number) => void;
  addRound: Action;
}) {
  const setGoal: Action = { label: m.setGoal, run: () => navigate('/goal') };
  const openRound = (round: number): Action => ({
    label: rm.pick.open(round),
    run: () => onOpenRound(round),
  });
  const view = pickText(pick);
  const action = ((): Action | null => {
    switch (pick.kind) {
      case 'none':
        if (pick.why === 'one-round') return null;
        return pick.why === 'incomplete' ? openRound(pick.skipped[0]!) : setGoal;
      case 'close':
        return pick.by === 'required' ? setGoal : null;
      case 'unsure':
        return openRound(pick.checks[0]!.round);
      case 'pick':
        return null;
    }
  })();
  // 아직 견줄 수 없으면 까닭이 곧 할 일이라 그 말이 제목이다
  const none = pick.kind === 'none';

  return (
    <section class="factors-pick" aria-label={rm.pick.label}>
      <PageHeader
        kind="sentence"
        title={none ? view.text : view.title}
        note={none ? undefined : view.text}
      />
      {view.more && <p class="uma-muted">{view.more}</p>}
      {view.passed && <p class="uma-muted">{view.passed}</p>}
      {!none && view.note && <p class="uma-muted">{view.note}</p>}
      <div class="factors-main">
        {action && (
          <Button variant="primary" size="lg" block onClick={action.run}>
            {action.label}
          </Button>
        )}
        <Button
          variant={action ? 'secondary' : 'primary'}
          size="lg"
          block
          icon="plus"
          disabled={addRound.disabled}
          onClick={addRound.run}
        >
          {addRound.label}
        </Button>
      </div>
    </section>
  );
}
