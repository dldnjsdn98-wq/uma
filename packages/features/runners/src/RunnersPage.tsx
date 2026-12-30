/**
 * 주자 점검(RUN): 저장한 주자를 현재 목표에 견준다. 처음에는 결론과 다음에 챙길 스킬만 보이고
 * 자세한 구성은 접어 둔다(docs/05 8장). 주자 값은 옆의 드로어에서 고친다.
 */
import { useMemo, useState } from 'preact/hooks';
import { createId } from '@uma/core';
import type { FeaturePageProps } from '@uma/schema';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { activeGuideTargets } from '@uma/feature-guides/selectors';
import { navigate, useLoad } from '@uma/runtime';
import {
  Button,
  Chip,
  ChipGroup,
  EmptyState,
  HelpIcon,
  IconButton,
  Notice,
  PageHeader,
  Segmented,
  Skeleton,
  toast,
} from '@uma/ui';
import { save } from './actions.ts';
import { CheckList } from './CheckList.tsx';
import { CompareView } from './CompareView.tsx';
import { loadRunnersData } from './data.ts';
import { Details } from './Details.tsx';
import { RunnerDrawer } from './editor/RunnerDrawer.tsx';
import { m } from './messages.ts';
import { activeRunner, addRunner, newRunner, removeRunner, restoreRunner } from './model.ts';
import { NextSkills } from './NextSkills.tsx';
import { analyze, runnersState, useCourse, useGuides, type CheckContext } from './state.ts';
import { COMPARE_MIN, MAX_RUNNERS, type Runner } from './store.ts';
import type { SkillNames } from './view.ts';
import './runners.css';

type View = 'check' | 'compare';
const VIEWS = [
  { value: 'check' as const, label: m.view.check },
  { value: 'compare' as const, label: m.view.compare },
];

/** 주자 하나의 점검 결과 */
function Report({ runner, ctx, names }: { runner: Runner; ctx: CheckContext; names: SkillNames }) {
  const analysis = useMemo(() => analyze(runner, ctx), [runner, ctx]);
  return (
    <div class="runners-stack">
      {runner.review.length > 0 && (
        <Notice tone="warn">{m.summary.review(runner.review.length)}</Notice>
      )}
      <div class="runners-columns">
        <CheckList analysis={analysis} names={names} />
        <NextSkills
          analysis={analysis}
          pace={ctx.profile.goal.pace}
          names={names}
          index={ctx.data.index}
        />
      </div>
      <Details analysis={analysis} names={names} />
    </div>
  );
}

/** 지운 주자는 되돌릴 수 있다 */
async function remove(runner: Runner) {
  const at = runnersState.value.value.runners.findIndex((r) => r.id === runner.id);
  if (!(await save((s) => removeRunner(s, runner.id)))) return;
  toast.success(m.runners.removed(runner.name), {
    duration: 8000,
    action: {
      label: m.runners.undo,
      onClick: () => void save((s) => restoreRunner(s, runner, at)),
    },
  });
}

export default function RunnersPage(_: FeaturePageProps) {
  const { data, error, retry } = useLoad(loadRunnersData);
  const profile = activeGoalProfile.value;
  const status = goalProfileStatus.value;
  const targets = activeGuideTargets.value;
  const course = useCourse(profile?.course.courseKey);
  const guides = useGuides(profile?.goal);
  const [view, setView] = useState<View>('check');
  const [editing, setEditing] = useState(false);
  const s = runnersState.value.value;
  const runner = activeRunner(s);

  const names: SkillNames = (id) => data?.index.byId(id)?.name ?? id;
  const ctx = useMemo<CheckContext | null>(
    () =>
      data && profile && course !== undefined && guides
        ? { data, profile, course, guides, targets: targets ?? null }
        : null,
    [data, profile, course, guides, targets],
  );
  const ready = ctx != null && runnersState.loaded.value;

  const add = async () => {
    if (!data || !profile) return;
    if (s.runners.length >= MAX_RUNNERS) {
      toast.error(m.runners.full(MAX_RUNNERS));
      return;
    }
    const card = profile.goal.runnerCardId ? data.catalog.card(profile.goal.runnerCardId) : null;
    const next = newRunner(
      createId(),
      card?.display.name ?? m.runners.defaultName(s.runners.length + 1),
      card ? { id: card.id, uniqueId: card.skills.unique.at(-1) ?? null } : null,
    );
    if (!(await save((cur) => addRunner(cur, next)))) return;
    setView('check');
    setEditing(true);
  };

  const addButton = (
    <Button variant="primary" icon="plus" disabled={!ready} onClick={() => void add()}>
      {m.runners.add}
    </Button>
  );

  let body;
  if (error || status === 'error')
    body = (
      <EmptyState
        icon="warning"
        title={error ? m.loadFailed : m.goal.failed}
        action={
          error ? (
            <Button onClick={retry}>{m.retry}</Button>
          ) : (
            <Button onClick={() => navigate('/goal')}>{m.goal.open}</Button>
          )
        }
      />
    );
  else if (status === 'none')
    body = (
      <EmptyState
        icon="target"
        title={m.goal.none}
        action={
          <Button variant="primary" onClick={() => navigate('/goal')}>
            {m.goal.open}
          </Button>
        }
      />
    );
  else if (!ready)
    body = (
      <div aria-busy="true">
        <Skeleton lines={8} />
      </div>
    );
  else if (!runner) body = <EmptyState icon="trophy" title={m.runners.none} action={addButton} />;
  else
    body = (
      <div class="runners-stack">
        <div class="runners-row runners-row--spread">
          <span>
            <span class="uma-muted">{m.goal.label}</span>{' '}
            <span class="uma-strong">
              {ctx.profile.race.name}, {m.paces[ctx.profile.goal.pace]}
            </span>
          </span>
          {s.runners.length >= COMPARE_MIN && (
            <Segmented items={VIEWS} value={view} onChange={setView} label={m.view.label} />
          )}
        </div>
        {view === 'compare' && s.runners.length >= COMPARE_MIN ? (
          <CompareView runners={s.runners} ctx={ctx} names={names} />
        ) : (
          <>
            <div class="runners-row runners-row--spread">
              <ChipGroup label={m.runners.label}>
                {s.runners.map((r) => (
                  <Chip
                    key={r.id}
                    selected={r.id === runner.id}
                    onClick={() => void save((cur) => ({ ...cur, activeId: r.id }))}
                  >
                    {r.name}
                  </Chip>
                ))}
              </ChipGroup>
              <div class="runners-row">
                <Button size="sm" icon="sliders" onClick={() => setEditing(true)}>
                  {m.runners.edit}
                </Button>
                <IconButton
                  icon="trash"
                  label={m.runners.remove}
                  onClick={() => {
                    setEditing(false);
                    void remove(runner);
                  }}
                />
              </div>
            </div>
            <Report runner={runner} ctx={ctx} names={names} />
          </>
        )}
      </div>
    );

  return (
    <>
      <PageHeader
        title={m.title}
        extra={
          <HelpIcon label={m.title} placement="bottom">
            {m.help}
          </HelpIcon>
        }
        actions={runner && status !== 'none' ? addButton : undefined}
      />
      {body}
      {ready && view === 'check' && (
        <RunnerDrawer
          runner={editing ? runner : null}
          onClose={() => setEditing(false)}
          data={ctx.data}
          profile={ctx.profile}
          names={names}
        />
      )}
    </>
  );
}
