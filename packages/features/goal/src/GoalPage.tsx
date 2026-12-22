import { useEffect, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import type { Goal } from '@uma/schema/goal';
import { navigate, todayKst, useLoad } from '@uma/runtime';
import {
  Button,
  Chip,
  ChipGroup,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  PageHeader,
  Skeleton,
  toast,
} from '@uma/ui';
import { activeGoal, deleteGoal, goalState, setActive } from './actions.ts';
import { retryProfile } from './engine.ts';
import { loadBase } from './data.ts';
import { GoalEditor } from './GoalEditor.tsx';
import { m } from './messages.ts';
import { activeGoalProfile, goalProfileStatus } from './selectors.ts';
import { ProfileView } from './ProfileView.tsx';
import './goal.css';

const fail = () => toast.error(m.saveFailed);

function GoalList({ goals, activeId }: { goals: readonly Goal[]; activeId: string | null }) {
  return (
    <ChipGroup label={m.list}>
      {goals.map((g) => (
        <Chip
          key={g.id}
          selected={g.id === activeId}
          onClick={() => g.id !== activeId && void setActive(g.id).catch(fail)}
        >
          {g.name}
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
  const wantsNew = query.get('new') === '1';

  useEffect(() => {
    if (wantsNew && base) {
      setEditor({ open: true, goal: null });
      navigate('/goal', { replace: true });
    }
  }, [wantsNew, base]);

  const actions = (
    <>
      {/* 공략 모음(T08)은 메뉴 대신 여기서 연다(docs/05 3장). 기능끼리는 경로로만 잇는다 */}
      <Button icon="map" onClick={() => navigate('/guides')}>
        {m.fromGuide}
      </Button>
      {/* 목표가 없으면 본문 빈 상태가 같은 주요 버튼을 가진다(주요 버튼은 한 화면에 하나) */}
      {(goal || !base || !goalState.loaded.value) && (
        <Button
          variant="primary"
          icon="plus"
          disabled={!base}
          onClick={() => setEditor({ open: true, goal: null })}
        >
          {m.create}
        </Button>
      )}
    </>
  );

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
      <EmptyState
        icon="target"
        title={m.none}
        action={
          <Button
            variant="primary"
            icon="plus"
            onClick={() => setEditor({ open: true, goal: null })}
          >
            {m.create}
          </Button>
        }
      />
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
      <PageHeader
        title={m.title}
        actions={
          <>
            {goal && profile && <HelpIcon label={m.title}>{m.noneHint}</HelpIcon>}
            {actions}
          </>
        }
      />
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
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={goal ? m.removeConfirm(goal.name) : ''}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              {m.editor.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                if (goal)
                  void deleteGoal(goal.id)
                    .then(() => toast.success(m.removed))
                    .catch(fail);
              }}
            >
              {m.remove}
            </Button>
          </>
        }
      />
    </>
  );
}
