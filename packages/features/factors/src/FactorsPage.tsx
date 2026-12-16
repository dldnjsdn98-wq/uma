import { useComputed, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { backupSlices, intents, navigate, persisted, usePlatform } from '@uma/runtime';
import type { FeaturePageProps } from '@uma/schema';
import { FACTOR_CATEGORIES, FACTOR_TONE, type FactorCategory } from '@uma/schema/factors';
import { exportBackup } from '@uma/storage';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import {
  FACTOR_CATEGORY_LABELS,
  FACTOR_STATUS_LABELS,
  describeReason,
  type FactorEvaluation,
} from '@uma/domain/factors';
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  HelpIcon,
  Icon,
  IconButton,
  PageHeader,
  Popover,
  Segmented,
  Select,
  Skeleton,
  Table,
  Tooltip,
  toast,
  type Column,
} from '@uma/ui';
import { CompareDrawer } from './CompareDrawer.tsx';
import { CriteriaDialog } from './CriteriaDialog.tsx';
import { FactorEditor } from './FactorEditor.tsx';
import { importLegacyFile } from './legacy-import.ts';
import { m } from './messages.ts';
import {
  categoryCell,
  courseCounts,
  scoreAll,
  sortScored,
  type ScoredIndividual,
} from './model.ts';
import {
  catalog,
  catalogFailed,
  deps,
  draftVersion,
  ensureCatalog,
  guideStatsFor,
  individuals,
  pastedImages,
  loaded,
} from './state.ts';
import { SORTS, draftStore, prefsStore, type FactorSort } from './store.ts';
import { STATUS_ICON, STATUS_TONE, ScoreBreakdown } from './view.tsx';
import { imagesFromClipboard } from './image-io.ts';
import './factors.css';

const prefs = persisted(prefsStore);
const draft = persisted(draftStore);

export default function FactorsPage({ subpath, query }: FeaturePageProps) {
  useEffect(() => void ensureCatalog(), []);
  if (subpath)
    return (
      <FactorEditor
        key={`${subpath}:${draftVersion.value}`}
        target={subpath}
        receiptComposite={query.get('receiptComposite')}
      />
    );
  return <FactorList />;
}

function FactorList() {
  const platform = usePlatform();
  // 목록에서 이미지를 붙여넣으면 새 개체 편집기를 열고 사진을 넘긴다(APP-07). 열린 대화상자 안에서는 하지 않는다
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const files = imagesFromClipboard(e);
      if (!files.length) return;
      e.preventDefault();
      pastedImages.value = files;
      navigate('/factors/new');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
  const criteriaOpen = useSignal(false);
  const view = useSignal<'summary' | 'categories'>('summary');
  const compareOpen = useSignal(false);
  const p = prefs.value.value;
  const scored = useComputed<ScoredIndividual[] | null>(() => {
    const cat = catalog.value;
    if (!cat || !loaded.value) return null;
    const list = scoreAll(
      individuals.value,
      cat,
      activeGoalProfile.value,
      prefs.value.value.criteria,
      guideStatsFor(activeGoalProfile.value),
    );
    return sortScored(list, prefs.value.value.sort);
  });
  const rows = (scored.value ?? []).filter((s) => !p.passOnly || s.evaluation.status === 'pass');
  const selected = new Set(p.compare);
  const toggle = (id: string) => {
    const next = selected.has(id)
      ? p.compare.filter((x) => x !== id)
      : [...p.compare, id].slice(-20);
    void prefs.update((v) => ({ ...v, compare: next }));
  };

  const doBackup = async () => {
    try {
      const out = await exportBackup(backupSlices(), {
        only: ['factors'],
        app: { version: platform.info.appVersion, platform: platform.kind },
      });
      const r = await platform.files.save({
        suggestedName: out.fileName,
        data: out.blob,
        filters: [{ name: 'ZIP', extensions: ['zip'] }],
      });
      if (r.saved) toast.success(m.backupSaved);
    } catch {
      toast.error(m.loadFailed);
    }
  };
  const doImport = async () => {
    const [file] = await platform.files.open({ filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file) return;
    try {
      const n = await importLegacyFile(deps(), file);
      toast.success(m.imported(n));
    } catch {
      toast.error(m.importFailed);
    }
  };

  const columns: Column<ScoredIndividual>[] = [
    {
      key: 'pick',
      header: '',
      width: '2.5rem',
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={selected.has(r.individual.id)}
            onChange={() => toggle(r.individual.id)}
            label={<span class="uma-visually-hidden">{`${r.individual.name} ${m.compare}`}</span>}
          />
        </span>
      ),
    },
    {
      key: 'name',
      header: m.col.name,
      sortValue: (r) => r.individual.name,
      cell: (r) => <span class="uma-strong">{r.individual.name}</span>,
    },
    // 판정은 이름 바로 뒤(폰에서 오른쪽이 잘려도 보이게, UI 점검 #05)
    {
      key: 'status',
      header: m.col.status,
      sortValue: (r) => r.evaluation.status,
      cell: (r) => (
        <Badge
          tone={STATUS_TONE[r.evaluation.status]}
          icon={STATUS_ICON[r.evaluation.status]}
          title={r.evaluation.reasons.map(describeReason).join('\n')}
        >
          {FACTOR_STATUS_LABELS[r.evaluation.status]}
        </Badge>
      ),
    },
    {
      key: 'score',
      header: m.col.score,
      numeric: true,
      sortValue: (r) => r.score?.score ?? -1,
      cell: (r) =>
        r.score ? (
          <Tooltip content={<ScoreBreakdown score={r.score} compact />}>
            <span class="uma-strong">{m.score(r.score.score)}</span>
          </Tooltip>
        ) : (
          <span class="uma-muted">—</span>
        ),
    },
    ...(view.value === 'categories'
      ? FACTOR_CATEGORIES.map((c): Column<ScoredIndividual> => ({
          key: `cat-${c}`,
          header: FACTOR_CATEGORY_LABELS[c],
          numeric: true,
          sortValue: (r) => r.evaluation.summary[c].types,
          cell: (r) => categoryText(r.evaluation, c),
          // 폰은 개체·판정·점수만(분류별 값은 편집기에서), UI 점검 #05
          phone: 'hide',
        }))
      : [
          {
            key: 'stat',
            phone: 'hide' as const,
            header: m.col.stat,
            numeric: true,
            cell: (r: ScoredIndividual) => starsOf(r.evaluation, 'stat'),
          },
          {
            key: 'aptitude',
            phone: 'hide' as const,
            header: m.col.aptitude,
            numeric: true,
            cell: (r: ScoredIndividual) => starsOf(r.evaluation, 'aptitude'),
          },
          {
            key: 'unique',
            phone: 'hide' as const,
            header: m.col.unique,
            numeric: true,
            cell: (r: ScoredIndividual) => starsOf(r.evaluation, 'unique'),
          },
          {
            key: 'white',
            phone: 'hide' as const,
            header: m.col.white,
            numeric: true,
            sortValue: (r: ScoredIndividual) => whiteTypes(r.evaluation),
            cell: (r: ScoredIndividual) => whiteText(r.evaluation),
          },
          {
            key: 'hidden',
            narrow: 'hide' as const,
            header: m.col.hidden,
            numeric: true,
            sortValue: (r: ScoredIndividual) => r.evaluation.summary.hidden.types,
            cell: (r: ScoredIndividual) => categoryText(r.evaluation, 'hidden'),
          },
        ]),
    {
      key: 'course',
      header: <span title={m.courseHelp}>{m.col.course}</span>,
      // 폰에서는 개체 이름 아래 둘째 줄로 접는다
      phone: { under: 'name', label: true },
      sortValue: (r) => r.evaluation.counts.valid,
      cell: (r) => {
        const c = courseCounts(r.evaluation);
        return <span class="factors-nowrap">{m.courseCounts(c.valid, c.excluded, c.check)}</span>;
      },
    },
  ];

  const compareRows = (scored.value ?? []).filter((s) => selected.has(s.individual.id));
  const goal = activeGoalProfile.value;

  return (
    <div class="factors-page">
      <PageHeader
        title={m.title}
        extra={<HelpIcon>{m.scoreHelp}</HelpIcon>}
        actions={
          <>
            {draft.value.value.individual && (
              <Button variant="ghost" onClick={() => navigate('/factors/draft')}>
                {m.resumeDraft}
              </Button>
            )}
            {intents.has('receipts.openWithImages') && (
              <Button variant="ghost" icon="receipt" onClick={() => navigate('/receipts')}>
                {m.openReceipts}
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => navigate('/factors/new')}>
              {m.add}
            </Button>
            <Popover
              trigger={<IconButton icon="more" label="더보기" variant="ghost" />}
              align="end"
              label="더보기"
            >
              <div class="factors-menu">
                <Button variant="ghost" icon="sliders" onClick={() => (criteriaOpen.value = true)}>
                  {m.criteria}
                </Button>
                <Button variant="ghost" icon="download" onClick={doBackup}>
                  {m.backup}
                </Button>
                <Button variant="ghost" icon="upload" onClick={doImport}>
                  {m.importLegacy}
                </Button>
              </div>
            </Popover>
          </>
        }
      />
      {goal && (
        <p class="factors-basis uma-muted">
          <Icon name="target" />
          <span>
            {m.basis(goal.goal.name, goal.race.name, m.paces[goal.goal.pace] ?? goal.goal.pace)}
          </span>
        </p>
      )}
      {goalProfileStatus.value === 'none' && (
        <div class="factors-row">
          <Badge tone="warn" icon="warning">
            {m.noGoal}
          </Badge>
          <Button size="sm" variant="ghost" onClick={() => navigate('/goal')}>
            {m.setGoal}
          </Button>
        </div>
      )}
      <div class="factors-row factors-row--spread">
        <div class="factors-row">
          <Select<FactorSort>
            label={m.sort.label}
            value={p.sort}
            onChange={(sort) => void prefs.update((v) => ({ ...v, sort }))}
            options={SORTS.map((s) => ({ value: s, label: m.sort.options[s] }))}
          />
          <Checkbox
            checked={p.passOnly}
            onChange={(passOnly) => void prefs.update((v) => ({ ...v, passOnly }))}
            label={m.passOnly}
          />
          <span class="uma-muted">{m.shown(rows.length, scored.value?.length ?? 0)}</span>
          <Segmented<'summary' | 'categories'>
            label={m.view.label}
            value={view.value}
            onChange={(v) => (view.value = v)}
            items={[
              { value: 'summary', label: m.view.summary },
              { value: 'categories', label: m.view.categories },
            ]}
          />
        </div>
        <Button
          size="sm"
          icon="cards"
          disabled={compareRows.length < 2}
          title={compareRows.length < 2 ? m.compareHint : undefined}
          onClick={() => (compareOpen.value = true)}
        >
          {m.compare} {compareRows.length > 0 ? compareRows.length : ''}
        </Button>
      </div>
      {catalogFailed.value ? (
        <EmptyState
          icon="error"
          title={m.loadFailed}
          action={<Button onClick={() => void ensureCatalog()}>{m.retry}</Button>}
        />
      ) : scored.value == null ? (
        <Skeleton lines={5} />
      ) : (
        <Table
          columns={columns}
          rows={rows}
          rowKey={(r) => r.individual.id}
          caption={m.title}
          onRowClick={(r) => navigate(`/factors/${r.individual.id}`)}
          empty={
            individuals.value.length ? (
              <EmptyState title={m.noMatch} />
            ) : (
              <EmptyState
                icon="star"
                title={m.empty}
                action={
                  <Button variant="primary" icon="plus" onClick={() => navigate('/factors/new')}>
                    {m.add}
                  </Button>
                }
              />
            )
          }
        />
      )}
      <CriteriaDialog open={criteriaOpen.value} onClose={() => (criteriaOpen.value = false)} />
      <CompareDrawer
        open={compareOpen.value}
        rows={compareRows}
        onClose={() => (compareOpen.value = false)}
      />
    </div>
  );
}

/** 분류 칸: "N종 S★"(+ 별 미확인 수), 없으면 — */
function categoryText(e: FactorEvaluation, cat: FactorCategory) {
  const c = categoryCell(e.summary[cat]);
  if (!c) return <span class="uma-muted">—</span>;
  return (
    <span class="factors-nowrap">
      {c.text}
      {c.unknown > 0 && <span class="uma-muted"> ({m.unknownStars(c.unknown)})</span>}
    </span>
  );
}

function starsOf(e: FactorEvaluation, cat: 'stat' | 'aptitude' | 'unique') {
  const s = e.summary[cat];
  return s.types ? `${s.stars}★` : <span class="uma-muted">—</span>;
}
const WHITE = (Object.keys(FACTOR_TONE) as (keyof typeof FACTOR_TONE)[]).filter(
  (c) => FACTOR_TONE[c] === 'skill',
);
const whiteTypes = (e: FactorEvaluation) => WHITE.reduce((n, c) => n + e.summary[c].types, 0);
function whiteText(e: FactorEvaluation) {
  const types = whiteTypes(e);
  const stars = WHITE.reduce((n, c) => n + e.summary[c].stars, 0);
  return types ? m.types(types, stars) : <span class="uma-muted">—</span>;
}
