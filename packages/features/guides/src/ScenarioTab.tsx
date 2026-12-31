import { useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { isListed } from '@uma/domain/kr-release';
import {
  gimmickKey,
  gimmicksFor,
  isCheckedBeforeKrRelease,
  isGimmickStale,
  mergeGimmicks,
  timingLabel,
  type MergedGimmick,
} from '@uma/domain/guides';
import { navigate, todayKst, useLoad } from '@uma/runtime';
import type { TrainingScenario } from '@uma/schema/data';
import {
  ActionRow,
  Badge,
  Button,
  Collapsible,
  EmptyState,
  HelpIcon,
  IconButton,
  LinkList,
  Select,
} from '@uma/ui';
import { includeUnreleased, krDates } from '@uma/feature-shell/selectors';
import { CheckedAt } from './CheckedAt.tsx';
import { loadScenarioData, type ScenarioData } from './data.ts';
import { ExternalLink } from './ExternalLink.tsx';
import { GuidesHeader } from './GuideTabs.tsx';
import { LoadStatus } from './LoadStatus.tsx';
import { gimmickEdits } from './gimmick-actions.ts';
import type { EditTarget } from './gimmick-draft.ts';
import { GimmickEditor } from './GimmickEditor.tsx';
import { m } from './messages.ts';
import { scenarioChoice } from './model.ts';

/**
 * 시나리오 기믹 공략(GDE-04): 한국 서버에 나온 시나리오(DOM-08 isListed)를 고르면 기믹을 시점 순으로 보여 준다.
 * 기본 선택은 기믹이 있는 가장 최근 시나리오, 없으면 가장 최근 시나리오.
 */
export function ScenarioTab({ scenarioId }: { scenarioId: string | null }) {
  const { data, error, retry } = useLoad(loadScenarioData);
  return (
    <>
      <GuidesHeader tab="scenario" />
      {data ? (
        <ScenarioView data={data} scenarioId={scenarioId} />
      ) : (
        <LoadStatus error={error} retry={retry} />
      )}
    </>
  );
}

function ScenarioView({ data, scenarioId }: { data: ScenarioData; scenarioId: string | null }) {
  const today = todayKst.value;
  const includeUpcoming = includeUnreleased.value;
  const userEdits = gimmickEdits.value.value;
  const merged = useMemo(() => mergeGimmicks(data.gimmicks, userEdits), [data, userEdits]);
  const listed = (s: TrainingScenario, includeUpcoming: boolean) =>
    isListed(krDates(s.dates), { includeUpcoming, today });
  // krDates가 일정 보정 시그널을 읽는다. useMemo로 감싸면 보정이 바뀌어도 옛 목록이 남는다
  const { options: scenarios, current } = scenarioChoice(
    data.scenarios.filter((s) => listed(s, includeUpcoming)),
    merged,
    scenarioId,
    (s) => listed(s, false),
  );
  const [editing, setEditing] = useState<EditTarget | null>(null);
  // 시나리오를 바꾸면 편집을 닫는다. 열어 두면 화면에 없는 이전 시나리오에 저장된다
  useLayoutEffect(() => setEditing(null), [current?.id]);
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
  const add = () => setEditing({ kind: 'user', gimmick: null, scenarioId: current.id });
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
        <EmptyState
          icon="map"
          title={m.scenario.empty(current.nameKo)}
          action={
            <Button icon="plus" onClick={add}>
              {m.edit.add}
            </Button>
          }
        />
      ) : (
        <>
          <ol
            class="guides-gimmicks"
            aria-label={m.scenario.list(current.nameKo)}
            data-testid="gimmick-list"
          >
            {list.map((g) => (
              <GimmickRow
                key={g.key}
                g={g}
                today={today}
                jpBasis={
                  !!g.checkedAt && isCheckedBeforeKrRelease(g.checkedAt, krDates(current.dates))
                }
                onEdit={() => openEdit(g)}
              />
            ))}
          </ol>
          <div>
            <LinkList label={m.edit.add} plain>
              <ActionRow icon="plus" onClick={add}>
                {m.edit.add}
              </ActionRow>
            </LinkList>
            <Sources list={list} />
          </div>
        </>
      )}
      <GimmickEditor target={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function GimmickRow({
  g,
  today,
  jpBasis,
  onEdit,
}: {
  g: MergedGimmick;
  today: string;
  jpBasis: boolean;
  onEdit: () => void;
}) {
  const when = timingLabel(g.timing) ?? m.scenario.screen;
  return (
    <li class="guides-gimmick">
      <div class="guides-gimmick__head">
        <div class="guides-gimmick__name">
          <div class="guides-row">
            <span class="guides-gimmick__title">
              <span class="uma-strong">{g.name}</span>
              {g.reason && <HelpIcon label={m.scenario.reason}>{g.reason}</HelpIcon>}
            </span>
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
          </div>
          <span class="uma-muted uma-num">
            {jpBasis ? `${when}, ${m.evidence.server.jp}` : when}
          </span>
        </div>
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
    </li>
  );
}

/** 기믹마다의 원문과 확인한 날. 읽는 동안에는 필요 없어 맨 아래에 접는다(docs/05 2장) */
function Sources({ list }: { list: readonly MergedGimmick[] }) {
  const cited = list.filter((g) => g.source || g.checkedAt);
  if (!cited.length) return null;
  return (
    <Collapsible look="row" title={m.scenario.sources} value={m.count(cited.length)}>
      <ul class="uma-rows" aria-label={m.scenario.sources}>
        {cited.map((g) => (
          <li key={g.key} class="uma-row">
            <span class="uma-row__main uma-row__main--wrap">
              {g.source ? <ExternalLink href={g.source}>{g.name}</ExternalLink> : g.name}
              {g.checkedAt && (
                <span class="uma-row__desc uma-num">
                  <CheckedAt date={g.checkedAt} />
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Collapsible>
  );
}
