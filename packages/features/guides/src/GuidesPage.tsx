import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import type { FeaturePageProps } from '@uma/schema';
import type { GuideFile, GuidePace } from '@uma/schema/data';
import { ASSET_BASE, navigate, todayKst, useLoad } from '@uma/runtime';
import {
  Badge,
  EmptyState,
  ImageCard,
  SearchInput,
  Segmented,
  Select,
  Table,
  type Column,
} from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { loadGuidesData, type GuidesData } from './data.ts';
import { GuideDrawer } from './GuideDrawer.tsx';
import { m } from './messages.ts';
import {
  defaultEvent,
  eventOptions,
  filterItems,
  guideItems,
  guideReferences,
  paceOptions,
  repeatedItems,
  searchTargets,
  type GuideItem,
} from './model.ts';
import { ExternalLink } from './ExternalLink.tsx';
import { GuidesHeader } from './GuideTabs.tsx';
import { LoadStatus } from './LoadStatus.tsx';
import { ScenarioTab } from './ScenarioTab.tsx';
import './guides.css';

/** 주소로 탭을 나눈다: #/guides/scenario[/{시나리오 id}] = 시나리오 기믹(GDE-04), 그 밖 = 대회 공략 */
export default function GuidesPage({ subpath, query }: FeaturePageProps) {
  const [head, rest] = subpath.split('/');
  if (head === 'scenario') return <ScenarioTab scenarioId={rest || null} />;
  return <CompetitionTab subpath={subpath} query={query} />;
}

function CompetitionTab({ subpath, query }: FeaturePageProps) {
  const { data, error, retry } = useLoad(loadGuidesData);
  if (data)
    return <GuidesView data={data} eventId={subpath || null} openParam={query.get('open')} />;
  return (
    <>
      <GuidesHeader tab="competition" />
      <LoadStatus error={error} retry={retry} />
    </>
  );
}

/** 공략 모음(GDE-01): 대회별 공략 목록 · 검색 · 각질 필터 → 상세(GDE-02) */
function GuidesView({
  data,
  eventId,
  openParam,
}: {
  data: GuidesData;
  eventId: string | null;
  /** 명령 팔레트에서 연 공략(?open=항목 id) */
  openParam: string | null;
}) {
  const today = todayKst.value;
  const events = useMemo(() => eventOptions(data.guides, data.competitions, today), [data, today]);
  const event =
    events.find((e) => e.id === eventId) ??
    events.find((e) => e.id === defaultEvent(events)) ??
    null;
  const guides = useMemo(
    () => data.guides.filter((g) => g.eventId === event?.id),
    [data, event?.id],
  );
  const items = useMemo(() => guideItems(guides), [guides]);
  const repeated = useMemo(() => repeatedItems(items), [items]);
  const paces = paceOptions(items);
  const [query, setQuery] = useState('');
  const [paceSel, setPace] = useState<'all' | GuidePace>('all');
  const pace = paces.includes(paceSel) ? paceSel : 'all';
  const [openId, setOpenId] = useState<string | null>(openParam);
  useEffect(() => {
    if (openParam) setOpenId(openParam);
  }, [openParam]);

  const shown = filterItems(items, { query, pace }, (i) =>
    searchTargets(i, runnerLabel(data.catalog, i), m.paces[i.group.pace]),
  );
  const runners = shown.filter((i) => i.runner);
  const commons = shown.filter((i) => !i.runner);
  const toggle = (id: string) => setOpenId(id === openId ? null : id);
  const open = items.find((i) => i.id === openId) ?? null;

  if (!event)
    return (
      <>
        <GuidesHeader tab="competition" />
        <EmptyState icon="map" title={m.none} />
      </>
    );

  return (
    <>
      <GuidesHeader
        tab="competition"
        extra={
          <>
            {events.length < 2 && <span class="uma-muted">{event.name}</span>}
            {event.ended && <Badge>{m.ended}</Badge>}
          </>
        }
      />
      <div class="guides-stack">
        <div class="guides-row guides-toolbar">
          {events.length > 1 && (
            <div class="guides-select">
              <Select
                label={m.event}
                value={event.id}
                options={events.map((e) => ({ value: e.id, label: e.name }))}
                onChange={(id) => {
                  setOpenId(null);
                  navigate(`/guides/${id}`, { replace: true });
                }}
              />
            </div>
          )}
          <div class="guides-grow">
            <SearchInput
              label={m.search}
              placeholder={m.search}
              value={query}
              onChange={setQuery}
            />
          </div>
          <Segmented
            label={m.pace}
            value={pace}
            onChange={setPace}
            items={paces.map((p) => ({ value: p, label: p === 'all' ? m.all : m.paces[p] }))}
          />
        </div>
        {shown.length === 0 ? (
          <EmptyState icon="search" title={m.empty} />
        ) : (
          <>
            {runners.length > 0 && (
              <RunnerGrid
                items={runners}
                catalog={data.catalog}
                repeated={repeated}
                openId={openId}
                onToggle={toggle}
              />
            )}
            {commons.length > 0 && (
              <CommonTable
                items={commons}
                catalog={data.catalog}
                repeated={repeated}
                openId={openId}
                onToggle={toggle}
              />
            )}
          </>
        )}
        <References guides={guides} />
      </div>
      <GuideDrawer
        item={open}
        data={data}
        eventName={event.name}
        title={(i) => itemTitle(data.catalog, i)}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}

/** 주자 카드 이름과 의상(이미지 설명·검색용). 주자 한정이 없는 공략은 null */
const runnerLabel = (catalog: CatalogView, { runner }: GuideItem) =>
  runner && (catalog.card(runner.cardId)?.display.label ?? runner.name);

/** 항목 제목: 주자 이름 또는 '선행 공통' */
const itemTitle = (catalog: CatalogView, { runner, group }: GuideItem) =>
  runner
    ? (catalog.card(runner.cardId)?.display.name ?? runner.name)
    : m.common(m.paces[group.pace]);

interface ListProps {
  items: GuideItem[];
  catalog: CatalogView;
  /** 다른 공략에도 있어 공략 제목으로 구별할 항목 */
  repeated: ReadonlySet<string>;
  openId: string | null;
  /** 누른 공략을 열거나, 이미 열려 있으면 닫는다 */
  onToggle: (id: string) => void;
}

/** 주자 공략 카드 */
function RunnerGrid({ items, catalog, repeated, openId, onToggle }: ListProps) {
  return (
    <div class="uma-image-grid" role="list" aria-label={m.list} data-testid="guide-list">
      {items.map((i) => {
        const { cardId } = i.runner!;
        const card = catalog.card(cardId);
        const owned = ownership.hasCard(cardId);
        return (
          <div role="listitem" key={i.id}>
            <ImageCard
              src={assetUrl('cards', cardId, 112, ASSET_BASE)}
              alt={runnerLabel(catalog, i) ?? itemTitle(catalog, i)}
              title={itemTitle(catalog, i)}
              subtitle={
                repeated.has(i.id) ? i.guide.title : (card?.display.title ?? m.paces[i.group.pace])
              }
              size={112}
              selected={i.id === openId}
              onClick={() => onToggle(i.id)}
              overlay={
                owned ? undefined : (
                  <span class="guides-badge">
                    <Badge>{m.unowned}</Badge>
                  </span>
                )
              }
            />
          </div>
        );
      })}
    </div>
  );
}

/** 필수 스킬이나 편성이 있는지. 둘 다 없는 공략(목표 값·우선순위만 있음)은 0과 '없음' 대신 이름만 보인다 */
const hasCounts = (i: GuideItem) => i.group.required.length > 0 || i.presets.length > 0;

/** 이미지가 없는 주자 공통 공략은 카드 대신 레일선 행(docs/05 5.3, UI/UX #09) */
function CommonTable({ items, catalog, repeated, openId, onToggle }: ListProps) {
  const columns: Column<GuideItem>[] = [
    {
      key: 'guide',
      header: m.col.guide,
      cell: (i) =>
        repeated.has(i.id) ? `${itemTitle(catalog, i)} · ${i.guide.title}` : itemTitle(catalog, i),
    },
  ];
  if (items.some(hasCounts))
    columns.push(
      {
        key: 'required',
        header: m.col.required,
        numeric: true,
        cell: (i) => hasCounts(i) && i.group.required.length,
      },
      {
        key: 'presets',
        header: m.col.presets,
        cell: (i) => hasCounts(i) && m.presetCount(i.presets.length),
      },
    );
  return (
    <Table
      caption={m.commonList}
      columns={columns}
      rows={items}
      rowKey={(i) => i.id}
      selectedKey={openId}
      onRowClick={(i) => onToggle(i.id)}
    />
  );
}

function References({ guides }: { guides: readonly GuideFile[] }) {
  const { links, scenarios } = guideReferences(guides);
  if (!links.length && !scenarios.length) return null;
  return (
    <section class="guides-links" aria-label={m.links}>
      <h2 class="uma-muted">{m.links}</h2>
      <div class="guides-row">
        {links.map((l) => (
          <ExternalLink key={l.url} href={l.url}>
            {l.label}
          </ExternalLink>
        ))}
        {scenarios.map((s) => (
          <ExternalLink key={s.id} href={s.source}>
            {m.scenarioLink(s.name)}
          </ExternalLink>
        ))}
      </div>
    </section>
  );
}
