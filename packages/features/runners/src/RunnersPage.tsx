/**
 * 주자 점검(RUN): 저장한 주자를 현재 목표에 견준다. 처음에는 결론과 다음에 챙길 스킬만 보이고
 * 자세한 구성은 접어 둔다(docs/05 8장). 주자 값은 옆의 드로어에서 고친다.
 */
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { createId } from '@uma/core';
import type { FeaturePageProps } from '@uma/schema';
import type { GoalProfile } from '@uma/schema/goal';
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
  Skeleton,
  Tabs,
  toast,
} from '@uma/ui';
import { canFindCards, findCards, save } from './actions.ts';
import { CheckList } from './CheckList.tsx';
import { CompareView } from './CompareView.tsx';
import { loadRunnersData } from './data.ts';
import { Details } from './Details.tsx';
import { RunnerDrawer } from './editor/RunnerDrawer.tsx';
import { m } from './messages.ts';
import {
  activeRunner,
  addRunner,
  deckTargets,
  newRunner,
  removeRunner,
  restoreRunner,
} from './model.ts';
import { NextSkills } from './NextSkills.tsx';
import { analyze, runnersState, useCourse, useGuides, type CheckContext } from './state.ts';
import { COMPARE_MIN, MAX_RUNNERS, type Runner } from './store.ts';
import { headline, nextStep, type SkillNames } from './view.ts';
import './runners.css';

type View = 'check' | 'compare';
const VIEWS = [
  { value: 'check' as const, label: m.view.check },
  { value: 'compare' as const, label: m.view.compare },
];

/** 견주는 목표: 대회와 각질 */
const goalText = (p: GoalProfile) => `${p.race.name}, ${m.paces[p.goal.pace]}`;

const help = (
  <HelpIcon label={m.title} placement="bottom">
    {m.help}
  </HelpIcon>
);

/** 주자 하나의 점검 결과: 한 문장과 지금 할 일 하나, 부족한 것, 다음에 챙길 것 */
function Report({
  runner,
  ctx,
  names,
  picker,
  onEdit,
}: {
  runner: Runner;
  ctx: CheckContext;
  names: SkillNames;
  picker: ComponentChildren;
  onEdit: () => void;
}) {
  const analysis = useMemo(() => analyze(runner, ctx), [runner, ctx]);
  const { index } = ctx.data;
  const review = runner.review.length;
  /** 빠진 스킬을 덱의 '챙길 스킬로 카드 찾기'에 더하고 그 화면을 연다 */
  const wanted = canFindCards() && analysis.hasSkills ? deckTargets(analysis.missing, index) : [];
  const find = () => void findCards(wanted);
  const step = nextStep(analysis, review, wanted.length);
  const main = headline(analysis.checks, review);
  return (
    <div class="runners-page">
      <div class="runners-main">
        <div class="runners-stack runners-head">
          <PageHeader kind="sentence" title={main} note={goalText(ctx.profile)} extra={help} />
          {picker}
          {/* 제목이 이미 말했으면 되풀이하지 않는다 */}
          {review > 0 && main !== m.headline.photo(review) && (
            <Notice tone="warn">{m.summary.review(review)}</Notice>
          )}
          {step && (
            <Button variant="primary" size="lg" block onClick={step === 'cards' ? find : onEdit}>
              {step === 'cards' ? m.deck.find(wanted.length) : m.step[step]}
            </Button>
          )}
        </div>
        <CheckList analysis={analysis} names={names} />
      </div>
      <div class="runners-side">
        <NextSkills
          analysis={analysis}
          pace={ctx.profile.goal.pace}
          names={names}
          index={index}
          action={
            step !== 'cards' &&
            wanted.length > 0 && (
              <Button size="sm" icon="deck" onClick={find}>
                {m.deck.find(wanted.length)}
              </Button>
            )
          }
        />
        <Details analysis={analysis} names={names} />
      </div>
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

  /** 고르는 칩 뒤에 붙는 작은 버튼 */
  const addMore = (
    <Button size="sm" variant="ghost" icon="plus" onClick={() => void add()}>
      {m.runners.add}
    </Button>
  );

  if (error || status === 'error')
    return (
      <>
        <PageHeader title={m.title} extra={help} />
        <EmptyState
          icon="warning"
          title={error ? m.loadFailed : m.goal.failed}
          action={
            error ? (
              <Button onClick={retry}>{m.retry}</Button>
            ) : (
              <Button onClick={() => navigate('/goal')}>{m.goal.set}</Button>
            )
          }
        />
      </>
    );
  if (status === 'none')
    return (
      <>
        <PageHeader kind="sentence" title={m.goal.none} extra={help} />
        <Button variant="primary" size="lg" block onClick={() => navigate('/goal')}>
          {m.goal.set}
        </Button>
      </>
    );
  if (!ready)
    return (
      <>
        <PageHeader title={m.title} extra={help} />
        <div aria-busy="true">
          <Skeleton lines={8} />
        </div>
      </>
    );
  if (!runner)
    return (
      <>
        <PageHeader
          kind="sentence"
          title={m.runners.none}
          note={goalText(ctx.profile)}
          extra={help}
        />
        <Button variant="primary" size="lg" block onClick={() => void add()}>
          {m.runners.add}
        </Button>
      </>
    );

  const picker = (
    <div class="runners-section">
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
      {/* 주자가 여럿이라 칩이 줄을 바꿔도 더하기·고치기·삭제는 한 줄에 남는다 */}
      <div class="runners-row runners-row--spread">
        {addMore}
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
    </div>
  );
  const report = (
    <Report
      runner={runner}
      ctx={ctx}
      names={names}
      picker={picker}
      onEdit={() => setEditing(true)}
    />
  );
  const canCompare = s.runners.length >= COMPARE_MIN;
  const comparing = canCompare && view === 'compare';
  return (
    <>
      {!canCompare ? (
        report
      ) : (
        <Tabs items={VIEWS} value={view} onChange={setView} label={m.view.label}>
          {!comparing ? (
            report
          ) : (
            <>
              <PageHeader title={m.compare.caption} note={goalText(ctx.profile)} extra={help} />
              <CompareView runners={s.runners} ctx={ctx} names={names} add={addMore} />
            </>
          )}
        </Tabs>
      )}
      {!comparing && (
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
