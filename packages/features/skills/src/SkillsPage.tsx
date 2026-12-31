import { useSignal } from '@preact/signals';
import { useMemo, useRef } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { intents, navigate, persisted, todayKst, useLoad } from '@uma/runtime';
import {
  Button,
  EmptyState,
  PageHeader,
  Skeleton,
  Table,
  ThemeProvider,
  Tabs,
  toast,
} from '@uma/ui';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { loadSkillsData, type SkillsData } from './data.ts';
import { FactorsTab } from './FactorsTab.tsx';
import { m } from './messages.ts';
import {
  activeRace,
  DEFAULT_FILTERS,
  filterRows,
  judgeRows,
  keepOrder,
  withMarks,
  type RacePrefs,
  type RowFilters,
} from './model.ts';
import { RacePanel } from './RacePanel.tsx';
import { skillColumns } from './SkillColumns.tsx';
import { SkillDrawer } from './SkillDrawer.tsx';
import { SkillFilters } from './SkillFilters.tsx';
import { effectiveMarks, setBaseRequired, setBookmark } from './marks.ts';
import { activeGoalMarks } from './selectors.ts';
import { prefsStore, type SkillPrefs } from './store.ts';
import './skills.css';

const prefs = persisted(prefsStore);
/** 검색·필터는 화면을 옮겨도 유지(새로고침하면 초기화) */
const filtersState = { value: DEFAULT_FILTERS };

type TabId = 'skills' | 'factors';

function SkillsTab({ data }: { data: SkillsData }) {
  const p = prefs.value.value;
  const today = todayKst.value;
  const filters = useSignal<RowFilters>(filtersState.value);
  const selected = useSignal<string | null>(null);
  const setFilters = (patch: Partial<RowFilters>) => {
    filters.value = { ...filters.value, ...patch };
    filtersState.value = filters.value;
  };
  const update = (patch: Partial<SkillPrefs>) =>
    prefs.update((cur) => ({ ...cur, ...patch })).catch(() => toast.error(m.saveFailed));

  const goalMarks = activeGoalMarks.value;
  const marks = useMemo(() => effectiveMarks(p, goalMarks), [p, goalMarks]);
  const goalId = goalMarks?.goalId ?? null;
  const toggleBookmark = (id: string, on: boolean) => {
    holdOrder();
    prefs.update((cur) => setBookmark(cur, goalId, id, on)).catch(() => toast.error(m.saveFailed));
  };
  // 목표가 있으면 필수는 목표의 것(goal.setSkillRequired), 없으면 도감의 기본 세트
  const toggleRequired = (id: string, on: boolean) => {
    holdOrder();
    (goalId
      ? intents.send('goal.setSkillRequired', { goalId, skillId: id, required: on })
      : prefs.update((cur) => setBaseRequired(cur, id, on))
    ).catch(() => toast.error(m.saveFailed));
  };

  const goal = activeGoalProfile.value;
  // 북마크나 필수를 고쳐도 다시 판정하지 않게 대회 설정만, 그것도 내용으로 견준다(D263).
  // 저장할 때마다 설정 전체가 새 객체로 온다
  const { raceId, useCustom, custom, pace } = p;
  const raceKey = JSON.stringify({ raceId, useCustom, custom, pace } satisfies RacePrefs);
  const race = useMemo(
    () => activeRace(JSON.parse(raceKey) as RacePrefs, data.competitions, today, goal),
    [raceKey, data, today, goal],
  );
  const values = useMemo(
    // 목표 화면과 같은 순서: 적합하고 얻을 수 있는 스킬(rank 있음)만 점수로, 나머지는 그 뒤
    () =>
      goal
        ? new Map(goal.skills.filter((v) => v.rank != null).map((v) => [v.skillId, v.score]))
        : null,
    [goal],
  );
  const judged = useMemo(() => (race ? judgeRows(data.index, race) : []), [data, race]);
  const rows = useMemo(() => withMarks(judged, marks, values), [judged, marks, values]);
  const f = filters.value;
  // 별이나 필수를 누르면 그때 보이던 순서를 붙잡아, 줄이 손가락 아래에서 옮겨 가거나 사라지지 않게 한다(D475).
  // 필터, 정렬, 대회, 목표를 바꾸거나 화면을 다시 열면 새로 정렬한다
  const orderKey = useMemo(() => JSON.stringify([f, goalId, race]), [f, goalId, race]);
  const held = useRef<{ key: string; ids: string[] } | null>(null);
  if (held.current?.key !== orderKey) held.current = null;
  const heldIds = held.current?.ids;
  const visible = useMemo(
    () => (heldIds ? keepOrder(rows, heldIds) : filterRows(rows, f)),
    [rows, f, heldIds],
  );
  const holdOrder = () => {
    held.current ??= { key: orderKey, ids: visible.map((r) => r.id) };
  };
  const goalStatus = goalProfileStatus.value;
  // 목표가 있는데 프로필이 아직 없으면 임시 선택으로 판정하지 않는다
  if (!goal && goalStatus === 'loading')
    return (
      <div aria-busy="true">
        <Skeleton lines={8} />
      </div>
    );
  if (!goal && goalStatus === 'error')
    return (
      <EmptyState
        icon="warning"
        title={m.goalFailed}
        action={<Button onClick={() => navigate('/goal')}>{m.race.changeGoal}</Button>}
      />
    );
  if (!race) return <EmptyState title={m.loadFailed} />;
  const columns = skillColumns({
    onBookmark: toggleBookmark,
    onRequired: toggleRequired,
  });
  const selectedRow = selected.value ? (rows.find((r) => r.id === selected.value) ?? null) : null;

  return (
    <div class="skills-stack">
      <RacePanel
        prefs={p}
        competitions={data.competitions}
        race={race}
        today={today}
        onChange={update}
      />
      <SkillFilters
        filters={f}
        savedCount={new Set([...marks.bookmarks, ...marks.required]).size}
        visibleCount={visible.length}
        onChange={setFilters}
      />
      <ThemeProvider density="compact">
        <Table
          caption={m.title}
          columns={columns}
          rows={visible}
          rowKey={(r) => r.id}
          selectedKey={selected.value}
          onRowClick={(r) => (selected.value = r.id)}
          maxHeight="70vh"
          virtual
          empty={
            <EmptyState
              icon="search"
              title={m.empty}
              action={<Button onClick={() => setFilters(DEFAULT_FILTERS)}>{m.clearFilters}</Button>}
            />
          }
        />
      </ThemeProvider>
      <SkillDrawer
        row={selectedRow}
        index={data.index}
        race={race}
        pace={race.pace}
        onClose={() => (selected.value = null)}
        onSelect={(id) => (selected.value = id)}
      />
    </div>
  );
}

export default function SkillsPage({ subpath }: FeaturePageProps) {
  const tab: TabId = subpath === 'factors' ? 'factors' : 'skills';
  const { data, error, retry } = useLoad(loadSkillsData);
  return (
    <>
      <PageHeader title={m.title} />
      <Tabs<TabId>
        label={m.tabs.label}
        value={tab}
        onChange={(t) => navigate(t === 'skills' ? '/skills' : `/skills/${t}`, { replace: true })}
        items={[
          { value: 'skills', label: m.tabs.skills, icon: 'book' },
          { value: 'factors', label: m.tabs.factors, icon: 'factor' },
        ]}
      >
        {error ? (
          <EmptyState
            icon="error"
            title={m.loadFailed}
            action={<Button onClick={retry}>{m.retry}</Button>}
          />
        ) : !data ? (
          <div aria-busy="true">
            <Skeleton lines={8} />
          </div>
        ) : tab === 'skills' ? (
          <SkillsTab data={data} />
        ) : (
          <FactorsTab index={data.index} />
        )}
      </Tabs>
    </>
  );
}
