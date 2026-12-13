import { useEffect, useMemo, useState } from 'preact/hooks';
import { isListed } from '@uma/domain/kr-release';
import {
  gimmickKey,
  gimmicksFor,
  isGimmickStale,
  mergeGimmicks,
  timingLabel,
  type MergedGimmick,
} from '@uma/domain/guides';
import { navigate, todayKst } from '@uma/runtime';
import type { TrainingScenario } from '@uma/schema/data';
import {
  Badge,
  Button,
  EmptyState,
  HelpIcon,
  Icon,
  IconButton,
  PageHeader,
  Select,
  Skeleton,
} from '@uma/ui';
import { includeUnreleased, krDates } from '@uma/feature-shell/selectors';
import { loadScenarioData, type ScenarioData } from './data.ts';
import { GuideTabs } from './GuideTabs.tsx';
import { gimmickEdits } from './gimmick-actions.ts';
import { GimmickEditor, type EditTarget } from './GimmickEditor.tsx';
import { m } from './messages.ts';
import { scenarioChoice } from './model.ts';

function useScenarioData() {
  const [state, setState] = useState<{ data?: ScenarioData; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadScenarioData().then(
      (data) => alive && setState({ data }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((n) => n + 1)) };
}

/**
 * 시나리오 기믹 공략(GDE-04): 한국 서버에 나온 시나리오(DOM-08 isListed)를 고르면 기믹을 시점 순으로 보여 준다.
 * 기본 선택은 기믹이 있는 가장 최근 시나리오, 없으면 가장 최근 시나리오.
 */
export function ScenarioTab({ scenarioId }: { scenarioId: string | null }) {
  const { data, error, retry } = useScenarioData();
  const header = (
    <>
      <PageHeader title={m.title} />
      <GuideTabs value="scenario" />
    </>
  );
  if (error)
    return (
      <>
        {header}
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={retry}>{m.retry}</Button>}
        />
      </>
    );
  if (!data)
    return (
      <>
        {header}
        <Skeleton lines={6} />
      </>
    );
  return (
    <>
      {header}
      <ScenarioView data={data} scenarioId={scenarioId} />
    </>
  );
}

function ScenarioView({ data, scenarioId }: { data: ScenarioData; scenarioId: string | null }) {
  const today = todayKst.value;
  const includeUpcoming = includeUnreleased.value;
  const userEdits = gimmickEdits.value.value;
  const merged = useMemo(() => mergeGimmicks(data.gimmicks, userEdits), [data, userEdits]);
  const { options: scenarios, current } = useMemo(
    () =>
      scenarioChoice(
        data.scenarios.filter((s) => isListed(krDates(s.dates), { includeUpcoming, today })),
        merged,
        scenarioId,
      ),
    [data, merged, includeUpcoming, today, scenarioId],
  );
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const withGimmicks = (s: TrainingScenario) => gimmicksFor(merged, s.id).length > 0;
  const list = current ? gimmicksFor(merged, current.id) : [];
  const defaults = useMemo(
    () => new Map(data.gimmicks.map((g) => [gimmickKey(g), g] as const)),
    [data],
  );
  const openEdit = (g: MergedGimmick) =>
    setEditing(
      g.origin === 'user'
        ? {
            kind: 'user',
            gimmick: userEdits.added.find((u) => u.id === g.id) ?? null,
            scenarioId: g.scenarioId,
          }
        : { kind: 'default', gimmick: defaults.get(g.key)!, edit: userEdits.edits[g.key] ?? null },
    );

  if (!current) return <EmptyState icon="map" title={m.scenario.none} />;
  const addButton = (
    <Button
      icon="plus"
      onClick={() => setEditing({ kind: 'user', gimmick: null, scenarioId: current.id })}
    >
      {m.edit.add}
    </Button>
  );
  return (
    <div class="guides-stack">
      <div class="guides-row guides-toolbar">
        <div class="guides-select">
          <Select
            label={m.scenario.label}
            value={current.id}
            options={scenarios.map((s) => ({
              value: s.id,
              label: withGimmicks(s) ? s.nameKo : m.scenario.emptyOption(s.nameKo),
            }))}
            onChange={(id) => navigate(`/guides/scenario/${id}`, { replace: true })}
          />
        </div>
        {list.length > 0 && addButton}
      </div>
      {list.length === 0 ? (
        <EmptyState icon="map" title={m.scenario.empty(current.nameKo)} action={addButton} />
      ) : (
        <ol
          class="guides-gimmicks"
          aria-label={m.scenario.list(current.nameKo)}
          data-testid="gimmick-list"
        >
          {list.map((g) => (
            <GimmickRow key={g.key} g={g} today={today} onEdit={() => openEdit(g)} />
          ))}
        </ol>
      )}
      <GimmickEditor target={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function GimmickRow({ g, today, onEdit }: { g: MergedGimmick; today: string; onEdit: () => void }) {
  const when = timingLabel(g.timing) ?? m.scenario.screen;
  return (
    <li class="guides-gimmick">
      <div class="guides-row">
        <span class="uma-muted uma-num">{when}</span>
        <span class="uma-strong">{g.name}</span>
        {g.reason && <HelpIcon label={m.scenario.reason}>{g.reason}</HelpIcon>}
        {g.origin === 'edited' && <Badge>{m.edit.edited}</Badge>}
        {g.origin === 'user' && <Badge>{m.edit.mine}</Badge>}
        {g.defaultChanged && (
          <Badge tone="warn" icon="warning">
            {m.edit.defaultChanged}
          </Badge>
        )}
        {g.checkedAt && g.origin === 'default' && isGimmickStale(g.checkedAt, today) && (
          <Badge tone="warn" icon="warning">
            {m.scenario.stale}
          </Badge>
        )}
        <IconButton icon="sliders" label={m.edit.open(g.name)} size="sm" onClick={onEdit} />
      </div>
      {g.choices.length > 0 ? (
        <ol class="guides-choices" aria-label={m.scenario.choices}>
          {g.choices.map((c, i) => (
            <li key={`${i}-${c}`}>{c}</li>
          ))}
        </ol>
      ) : (
        <p class="guides-text uma-muted">{m.edit.noChoices}</p>
      )}
      {g.memo && <p class="guides-text uma-muted">{m.edit.memoLine(g.memo)}</p>}
      {(g.checkedAt || g.source) && (
        <div class="guides-row uma-muted">
          {g.checkedAt && <span class="uma-num">{m.checkedAt(g.checkedAt)}</span>}
          {g.source && (
            <a class="guides-link" href={g.source} target="_blank" rel="noopener noreferrer">
              {m.detail.source}
              <Icon name="external" size={14} />
            </a>
          )}
        </div>
      )}
    </li>
  );
}
