import { useComputed, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { intents, navigate, persisted, usePlatform } from '@uma/runtime';
import type { FeaturePageProps } from '@uma/schema';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { imagesFromClipboard } from '@uma/workers/image-io';
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  HelpIcon,
  Icon,
  LinkList,
  LinkRow,
  Segmented,
  Select,
  Skeleton,
  Table,
  toast,
} from '@uma/ui';
import { setInheritOnly } from './actions.ts';
import { listColumns, type ListView } from './columns.tsx';
import { CompareDrawer } from './CompareDrawer.tsx';
import { CriteriaDialog } from './CriteriaDialog.tsx';
import { FactorEditor } from './FactorEditor.tsx';
import { AddButton, ListHeader, ReadButton } from './ListHeader.tsx';
import { m } from './messages.ts';
import { scoreAll, sortScored, type ScoredIndividual } from './model.ts';
import { REROLL_PATH, rerollIdOf } from './reroll/paths.ts';
import { RerollPage } from './reroll/RerollPage.tsx';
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
import { SORTS, filtersStore, prefsStore, type FactorSort } from './store.ts';
import './factors.css';

const prefs = persisted(prefsStore);
const filters = persisted(filtersStore);

export default function FactorsPage({ subpath, query }: FeaturePageProps) {
  useEffect(() => void ensureCatalog(), []);
  const rerollId = rerollIdOf(subpath);
  if (rerollId !== null) return <RerollPage id={rerollId} />;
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
  const view = useSignal<ListView>('summary');
  const compareOpen = useSignal(false);
  const p = prefs.value.value;
  const inheritOnlyOnly = filters.value.value.inheritOnly;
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
  const rows = (scored.value ?? []).filter(
    (s) =>
      (!p.passOnly || s.evaluation.status === 'pass') &&
      (!inheritOnlyOnly || s.individual.inheritOnly),
  );
  const selected = new Set(p.compare);
  const toggle = (id: string) => {
    const next = selected.has(id)
      ? p.compare.filter((x) => x !== id)
      : [...p.compare, id].slice(-20);
    void prefs.update((v) => ({ ...v, compare: next }));
  };

  const mark = (id: string, on: boolean) =>
    void setInheritOnly(deps(), id, on).catch(() => toast.error(m.inheritOnly.failed));

  const columns = listColumns(view.value, selected, toggle, mark);
  const compareRows = (scored.value ?? []).filter((s) => selected.has(s.individual.id));
  const cannotCompare = compareRows.length < 2;
  // 개체가 하나도 없으면 표의 빈 안내가 대신한다
  const showHint = cannotCompare && !!scored.value?.length;
  const goal = activeGoalProfile.value;
  const empty = scored.value?.length === 0;
  const canRead = !!usePlatform().capture;

  return (
    <div class="factors-page">
      <ListHeader empty={empty} onCriteria={() => (criteriaOpen.value = true)} />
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
      {!empty && (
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
            <Checkbox
              checked={inheritOnlyOnly}
              onChange={(inheritOnly) => void filters.update((v) => ({ ...v, inheritOnly }))}
              label={m.inheritOnly.only}
            />
            <span class="uma-muted">{m.shown(rows.length, scored.value?.length ?? 0)}</span>
            <HelpIcon label={m.courseHelp}>{m.courseLegend}</HelpIcon>
            {/* 폰의 표는 두 보기가 같아 고를 것이 없다 */}
            <span class="factors-wide">
              <Segmented<ListView>
                label={m.view.label}
                value={view.value}
                onChange={(v) => (view.value = v)}
                items={[
                  { value: 'summary', label: m.view.summary },
                  { value: 'categories', label: m.view.categories },
                ]}
              />
            </span>
          </div>
          <div class="factors-row">
            {showHint && (
              <span id="factors-compare-hint" class="uma-muted">
                {m.compareHint}
              </span>
            )}
            <Button
              size="sm"
              icon="compare"
              disabled={cannotCompare}
              aria-describedby={showHint ? 'factors-compare-hint' : undefined}
              onClick={() => (compareOpen.value = true)}
            >
              {m.compare} {compareRows.length > 0 ? compareRows.length : ''}
            </Button>
          </div>
        </div>
      )}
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
                  <div class="factors-row">
                    {canRead && <ReadButton />}
                    <AddButton />
                  </div>
                }
              />
            )
          }
        />
      )}
      <LinkList label={m.tools} plain>
        <LinkRow href={`#${REROLL_PATH}`} description={m.rerollNote}>
          {m.reroll}
        </LinkRow>
        {intents.has('receipts.openWithImages') && (
          <LinkRow href="#/receipts" description={m.receiptsNote}>
            {m.openReceipts}
          </LinkRow>
        )}
      </LinkList>
      <CriteriaDialog open={criteriaOpen.value} onClose={() => (criteriaOpen.value = false)} />
      <CompareDrawer
        open={compareOpen.value}
        rows={compareRows}
        onClose={() => (compareOpen.value = false)}
      />
    </div>
  );
}
