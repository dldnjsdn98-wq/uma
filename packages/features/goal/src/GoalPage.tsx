import { useEffect, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import type { Goal } from '@uma/schema/goal';
import { navigate, todayKst, useLoad } from '@uma/runtime';
import {
  Button,
  Chip,
  ChipGroup,
  EmptyState,
  HelpIcon,
  IconButton,
  LinkList,
  LinkRow,
  PageHeader,
  Skeleton,
} from '@uma/ui';
import { activeGoal, goalState, saveFailed, setActive } from './actions.ts';
import { retryProfile } from './engine.ts';
import { loadBase } from './data.ts';
import { DeleteDialog } from './DeleteDialog.tsx';
import { GoalEditor } from './GoalEditor.tsx';
import { m } from './messages.ts';
import { activeGoalProfile, goalProfileStatus } from './selectors.ts';
import { ProfileView } from './ProfileView.tsx';
import './goal.css';

function GoalList({ goals, activeId }: { goals: readonly Goal[]; activeId: string | null }) {
  return (
    <ChipGroup label={m.list}>
      {goals.map((g) => (
        <Chip
          key={g.id}
          selected={g.id === activeId}
          onClick={() => g.id !== activeId && void setActive(g.id).catch(saveFailed)}
        >
          <span class="goal-chip-name">{g.name}</span>
        </Chip>
      ))}
    </ChipGroup>
  );
}

export default function GoalPage({ query }: FeaturePageProps) {
  const { data: base, error, retry } = useLoad(loadBase);
  const s = goalState.value.value;
  const goal = activeGoal(s);
  const profile = activeGoalProfile.value;
  const status = goalProfileStatus.value;
  const [editor, setEditor] = useState<{ open: boolean; goal: Goal | null }>({
    open: false,
    goal: null,
  });
  const [confirm, setConfirm] = useState(false);
  /** 다 읽었는데 목표가 없다 */
  const empty = !error && base != null && goalState.loaded.value && !goal;
  const wantsNew = query.get('new') === '1';

  useEffect(() => {
    if (wantsNew && base) {
      setEditor({ open: true, goal: null });
      navigate('/goal', { replace: true });
    }
  }, [wantsNew, base]);

  const openNew = () => setEditor({ open: true, goal: null });
  let body;
  if (error) {
    body = (
      <EmptyState
        icon="error"
        title={m.loadFailed}
        action={<Button onClick={retry}>{m.retry}</Button>}
      />
    );
  } else if (!base || !goalState.loaded.value) {
    body = (
      <div aria-busy="true">
        <Skeleton lines={8} />
      </div>
    );
  } else if (!goal) {
    body = (
      <div class="goal-stack goal-stack--loose goal-narrow">
        <Button variant="primary" size="lg" block onClick={openNew}>
          {m.createFirst}
        </Button>
        <LinkList label={m.waysLabel} plain>
          {/* 공략 모음(T08)은 메뉴 대신 여기서 연다(docs/05 3장). 기능끼리는 경로로만 잇는다 */}
          <LinkRow href="#/guides" description={m.fromGuideNote}>
            {m.fromGuide}
          </LinkRow>
        </LinkList>
      </div>
    );
  } else {
    body = (
      <div class="goal-stack">
        <div class="goal-row goal-row--spread">
          <GoalList goals={s.goals} activeId={s.activeId} />
          <div class="goal-row goal-row--loose">
            <IconButton
              icon="sliders"
              label={m.edit}
              onClick={() => setEditor({ open: true, goal })}
            />
            <IconButton icon="trash" label={m.remove} onClick={() => setConfirm(true)} />
          </div>
        </div>
        {status === 'error' ? (
          <EmptyState
            icon="warning"
            title={m.computeFailed}
            action={
              <div class="goal-row">
                <Button onClick={retryProfile}>{m.retry}</Button>
                <Button variant="ghost" onClick={() => setEditor({ open: true, goal })}>
                  {m.edit}
                </Button>
              </div>
            }
          />
        ) : !profile ? (
          <div aria-busy="true">
            <Skeleton lines={8} />
          </div>
        ) : (
          <ProfileView goal={goal} profile={profile} base={base} />
        )}
      </div>
    );
  }

  return (
    <>
      {empty ? (
        <PageHeader kind="sentence" title={m.none} />
      ) : (
        <PageHeader
          title={m.title}
          extra={goal && profile && <HelpIcon label={m.title}>{m.noneHint}</HelpIcon>}
          actions={
            <Button icon="plus" disabled={!base} onClick={openNew}>
              {m.create}
            </Button>
          }
        />
      )}
      {body}
      {base && (
        <GoalEditor
          open={editor.open}
          goal={editor.goal}
          base={base}
          today={todayKst.value}
          onClose={() => setEditor({ open: false, goal: null })}
        />
      )}
      {confirm && goal && (
        <DeleteDialog goals={s.goals} current={goal} onClose={() => setConfirm(false)} />
      )}
    </>
  );
}
