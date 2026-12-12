import { useEffect, useMemo, useState } from 'preact/hooks';
import { isListed } from '@uma/domain/kr-release';
import { gimmicksFor, isGimmickStale, timingLabel } from '@uma/domain/guides';
import { navigate, todayKst } from '@uma/runtime';
import type { ScenarioGimmick, TrainingScenario } from '@uma/schema/data';
import { Badge, Button, EmptyState, HelpIcon, Icon, PageHeader, Select, Skeleton } from '@uma/ui';
import { includeUnreleased, krDates } from '@uma/feature-shell/selectors';
import { loadScenarioData, type ScenarioData } from './data.ts';
import { GuideTabs } from './GuideTabs.tsx';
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
  const { options: scenarios, current } = useMemo(
    () =>
      scenarioChoice(
        data.scenarios.filter((s) => isListed(krDates(s.dates), { includeUpcoming, today })),
        data.gimmicks,
        scenarioId,
      ),
    [data, includeUpcoming, today, scenarioId],
  );
  const withGimmicks = (s: TrainingScenario) => gimmicksFor(data.gimmicks, s.id).length > 0;
  const list = current ? gimmicksFor(data.gimmicks, current.id) : [];

  if (!current) return <EmptyState icon="map" title={m.scenario.none} />;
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
      </div>
      {list.length === 0 ? (
        <EmptyState icon="map" title={m.scenario.empty(current.nameKo)} />
      ) : (
        <ol
          class="guides-gimmicks"
          aria-label={m.scenario.list(current.nameKo)}
          data-testid="gimmick-list"
        >
          {list.map((g) => (
            <GimmickRow key={g.id} g={g} today={today} />
          ))}
        </ol>
      )}
    </div>
  );
}

function GimmickRow({ g, today }: { g: ScenarioGimmick; today: string }) {
  const when = timingLabel(g.timing) ?? m.scenario.screen;
  return (
    <li class="guides-gimmick">
      <div class="guides-row">
        <span class="uma-muted uma-num">{when}</span>
        <span class="uma-strong">{g.name}</span>
        <HelpIcon label={m.scenario.reason}>{g.reason}</HelpIcon>
        {isGimmickStale(g.checkedAt, today) && (
          <Badge tone="warn" icon="warning">
            {m.scenario.stale}
          </Badge>
        )}
      </div>
      <ol class="guides-choices" aria-label={m.scenario.choices}>
        {g.choices.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      <div class="guides-row uma-muted">
        <span class="uma-num">{m.checkedAt(g.checkedAt)}</span>
        <a class="guides-link" href={g.source} target="_blank" rel="noopener noreferrer">
          {m.detail.source}
          <Icon name="external" size={14} />
        </a>
      </div>
    </li>
  );
}
