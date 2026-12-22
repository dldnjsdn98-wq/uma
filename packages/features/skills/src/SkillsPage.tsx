import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import type { SkillKind, SkillSort } from '@uma/domain/skills';
import { intents, navigate, persisted, todayKst } from '@uma/runtime';
import {
  Badge,
  Button,
  Checkbox,
  Chip,
  ChipGroup,
  EmptyState,
  PageHeader,
  SearchInput,
  Select,
  Skeleton,
  Table,
  ThemeProvider,
  Tabs,
  toast,
  type Column,
} from '@uma/ui';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { loadSkillsData, type SkillsData } from './data.ts';
import { FactorsTab } from './FactorsTab.tsx';
import { m } from './messages.ts';
import {
  activeRace,
  buildRows,
  DEFAULT_FILTERS,
  filterRows,
  type RowFilters,
  type SkillRow,
} from './model.ts';
import { RacePanel } from './RacePanel.tsx';
import { SkillDrawer } from './SkillDrawer.tsx';
import { effectiveMarks, setBaseRequired, setBookmark } from './marks.ts';
import { activeGoalMarks } from './selectors.ts';
import { prefsStore, type SkillPrefs } from './store.ts';
import { VerdictBadge } from './VerdictBadge.tsx';
import './skills.css';

const prefs = persisted(prefsStore);
/** 검색·필터는 화면을 옮겨도 유지(새로고침하면 초기화) */
const filtersState = { value: DEFAULT_FILTERS };

type TabId = 'skills' | 'factors';

function useSkillsData() {
  const [state, setState] = useState<{ data?: SkillsData; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadSkillsData().then(
      (data) => alive && setState({ data }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((n) => n + 1)) };
}

/** 체크박스 칸: 행 클릭(상세 열기)으로 번지지 않게 한다 */
function Mark({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (v: boolean) => void;
}) {
  const stop = (e: Event) => e.stopPropagation();
  // Enter·Space만 막는다(ESC는 상세 패널을 닫도록 통과시킨다)
  const stopKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  };
  return (
    <span onClick={stop} onKeyDown={stopKey}>
      <Checkbox
        checked={checked}
        onChange={onChange}
        label={<span class="uma-visually-hidden">{label}</span>}
      />
    </span>
  );
}

/** 북마크 별 토글: 눌림 상태 칩(강조색), 행 클릭(상세 열기)으로 번지지 않게 한다 */
function StarToggle({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (v: boolean) => void;
}) {
  const stop = (e: Event) => e.stopPropagation();
  return (
    <span onClick={stop} onKeyDown={stop}>
      <Chip selected={on} icon="star" title={label} onClick={() => onChange(!on)}>
        <span class="uma-visually-hidden">{label}</span>
      </Chip>
    </span>
  );
}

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
    prefs.update((cur) => ({ ...cur, ...patch })).catch(() => toast.error(m.loadFailed));

  const goalMarks = activeGoalMarks.value;
  const marks = useMemo(() => effectiveMarks(p, goalMarks), [p, goalMarks]);
  const goalId = goalMarks?.goalId ?? null;
  const toggleBookmark = (id: string, on: boolean) =>
    prefs.update((cur) => setBookmark(cur, goalId, id, on)).catch(() => toast.error(m.saveFailed));
  // 목표가 있으면 필수는 목표의 것(goal.setSkillRequired), 없으면 도감의 기본 세트
  const toggleRequired = (id: string, on: boolean) =>
    (goalId
      ? intents.send('goal.setSkillRequired', { goalId, skillId: id, required: on })
      : prefs.update((cur) => setBaseRequired(cur, id, on))
    ).catch(() => toast.error(m.saveFailed));

  const goal = activeGoalProfile.value;
  const race = useMemo(() => activeRace(p, data.competitions, today, goal), [p, data, today, goal]);
  const values = useMemo(
    // 목표 화면과 같은 순서: 적합하고 얻을 수 있는 스킬(rank 있음)만 점수로, 나머지는 그 뒤
    () =>
      goal
        ? new Map(goal.skills.filter((v) => v.rank != null).map((v) => [v.skillId, v.score]))
        : null,
    [goal],
  );
  const rows = useMemo(
    () => (race ? buildRows(data.index, race, marks, values) : []),
    [data, race, marks, values],
  );
  const f = filters.value;
  const visible = useMemo(() => filterRows(rows, f), [rows, f]);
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
  const selectedRow = selected.value ? (rows.find((r) => r.id === selected.value) ?? null) : null;

  const columns: Column<SkillRow>[] = [
    {
      key: 'bookmark',
      header: m.col.bookmark,
      width: '4.5rem',
      // 별 토글(UIUX #11): 체크박스 2열이 붙어 있던 것을 다른 모양의 큰 대상으로 나눈다
      cell: (r) => (
        <StarToggle
          on={r.bookmarked}
          label={m.bookmark(r.name)}
          onChange={(on) => void toggleBookmark(r.id, on)}
        />
      ),
    },
    {
      key: 'required',
      header: m.col.required,
      width: '3rem',
      // 폰: 별 아래 둘째 줄로 접는다(UIUX #05, 핵심 열 판정·Pt를 화면 안에 남긴다)
      phone: { under: 'bookmark', label: true },
      cell: (r) => (
        <Mark
          checked={r.required}
          label={m.required(r.name)}
          onChange={(on) => void toggleRequired(r.id, on)}
        />
      ),
    },
    {
      key: 'name',
      header: m.col.name,
      cell: (r) => (
        <span class="skills-name">
          {r.name}
          {r.entry.harm === 'debuff' && <Badge tone="warn">{m.badge.debuff}</Badge>}
          {r.entry.eventOnly && <Badge>{m.badge.eventOnly}</Badge>}
          {r.guide && <Badge tone="accent">{m.badge.guide}</Badge>}
          {!r.localized && <Badge>{m.badge.unlocalized}</Badge>}
        </span>
      ),
    },
    {
      key: 'kind',
      header: m.col.kind,
      width: '5rem',
      phone: { under: 'name' },
      cell: (r) => m.kinds[r.kind],
    },
    {
      key: 'fit',
      header: m.col.fit,
      width: '7rem',
      cell: (r) => <VerdictBadge judgement={r.judgement} />,
    },
    {
      key: 'cost',
      header: m.col.cost,
      numeric: true,
      width: '4rem',
      // 폰: 판정 아래 둘째 줄('Pt 170')로 접어 가로 스크롤 없이 보이게 한다
      phone: { under: 'fit', label: true },
      cell: (r) => (r.cost != null ? r.cost.toLocaleString('ko-KR') : m.none),
    },
  ];

  return (
    <div class="skills-stack">
      <RacePanel
        prefs={p}
        competitions={data.competitions}
        race={race}
        today={today}
        onChange={update}
      />
      <div class="skills-row">
        <div class="skills-grow">
          <SearchInput
            label={m.filter.search}
            placeholder={m.filter.placeholder}
            value={f.query}
            onChange={(query) => setFilters({ query })}
          />
        </div>
        <div class="skills-select">
          <Select<SkillKind | 'all'>
            label={m.filter.kind}
            value={f.kind}
            onChange={(kind) => setFilters({ kind })}
            options={(['all', 'normal', 'rare', 'unique', 'evolution', 'inherited'] as const).map(
              (k) => ({ value: k, label: m.kinds[k] }),
            )}
          />
        </div>
        <div class="skills-select">
          <Select<SkillSort>
            label={m.filter.sort}
            value={f.sort}
            onChange={(sort) => setFilters({ sort })}
            options={(['recommended', 'name', 'rarity', 'cost'] as const).map((k) => ({
              value: k,
              label: m.sorts[k],
            }))}
          />
        </div>
      </div>
      <div class="skills-row skills-row--spread">
        <ChipGroup label={m.filter.group}>
          <Chip
            selected={f.suitableOnly}
            onClick={() => setFilters({ suitableOnly: !f.suitableOnly })}
          >
            {m.filter.suitable}
          </Chip>
          <Chip
            selected={f.savedOnly}
            onClick={() => setFilters({ savedOnly: !f.savedOnly })}
            count={marks.bookmarks.length + marks.required.length}
          >
            {m.filter.saved}
          </Chip>
          <Chip
            selected={f.includeUnlocalized}
            onClick={() => setFilters({ includeUnlocalized: !f.includeUnlocalized })}
          >
            {m.filter.unlocalized}
          </Chip>
        </ChipGroup>
        <span data-testid="skill-count" aria-live="polite">
          {m.filter.count(visible.length)}
        </span>
      </div>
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
  const { data, error, retry } = useSkillsData();
  return (
    <>
      <PageHeader title={m.title} />
      <Tabs<TabId>
        label={m.tabs.label}
        value={tab}
        onChange={(t) => navigate(t === 'skills' ? '/skills' : `/skills/${t}`, { replace: true })}
        items={[
          { value: 'skills', label: m.tabs.skills, icon: 'book' },
          { value: 'factors', label: m.tabs.factors, icon: 'cards' },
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
