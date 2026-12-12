import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { FeaturePageProps } from '@uma/schema';
import type { GuidePace } from '@uma/schema/data';
import { ASSET_BASE, navigate, todayKst } from '@uma/runtime';
import {
  Badge,
  Button,
  EmptyState,
  Icon,
  ImageCard,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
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
  paceOptions,
  searchTargets,
  type GuideItem,
} from './model.ts';
import { GuideTabs } from './GuideTabs.tsx';
import { ScenarioTab } from './ScenarioTab.tsx';
import './guides.css';

function useGuidesData() {
  const [state, setState] = useState<{ data?: GuidesData; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadGuidesData().then(
      (data) => alive && setState({ data }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((n) => n + 1)) };
}

/** 공략 모음(GDE-01): 대회별 공략 목록 · 검색 · 각질 필터 → 상세(GDE-02) */
/** 주소로 탭을 나눈다: #/guides/scenario[/{시나리오 id}] = 시나리오 기믹(GDE-04), 그 밖 = 대회 공략 */
export default function GuidesPage({ subpath, query }: FeaturePageProps) {
  const [head, rest] = subpath.split('/');
  if (head === 'scenario') return <ScenarioTab scenarioId={rest || null} />;
  return <CompetitionTab subpath={subpath} query={query} />;
}

function CompetitionTab({ subpath, query }: FeaturePageProps) {
  const { data, error, retry } = useGuidesData();
  if (error)
    return (
      <>
        <PageHeader title={m.title} />
        <GuideTabs value="competition" />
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
        <PageHeader title={m.title} />
        <GuideTabs value="competition" />
        <Skeleton lines={6} />
      </>
    );
  return <GuidesView data={data} eventId={subpath || null} openParam={query.get('open')} />;
}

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
  const current = events.find((e) => e.id === eventId) ?? null;
  const event = current ?? events.find((e) => e.id === defaultEvent(events)) ?? null;
  const items = useMemo(
    () => guideItems(data.guides.filter((g) => g.eventId === event?.id)),
    [data, event?.id],
  );
  const paces = paceOptions(items);
  const [query, setQuery] = useState('');
  const [paceSel, setPace] = useState<'all' | GuidePace>('all');
  const pace = paces.includes(paceSel) ? paceSel : 'all';
  const [openId, setOpenId] = useState<string | null>(openParam);
  useEffect(() => {
    if (openParam) setOpenId(openParam);
  }, [openParam]);

  const runnerName = (i: GuideItem) =>
    i.runner ? (data.catalog.card(i.runner.cardId)?.display.label ?? i.runner.name) : null;
  const title = (i: GuideItem) =>
    i.runner
      ? (data.catalog.card(i.runner.cardId)?.display.name ?? i.runner.name)
      : m.common(m.paces[i.group.pace]);
  const shown = filterItems(items, { query, pace }, (i) =>
    searchTargets(i, runnerName(i), m.paces[i.group.pace]),
  );
  const open = items.find((i) => i.id === openId) ?? null;
  const guides = data.guides.filter((g) => g.eventId === event?.id);
  const links = [
    ...new Map(guides.flatMap((g) => g.links).map((l) => [l.url, l] as const)).values(),
  ];
  const scenarios = [
    ...new Map(
      guides.flatMap((g) => (g.scenario?.source ? [g.scenario] : [])).map((s) => [s.id, s]),
    ).values(),
  ];

  if (!event)
    return (
      <>
        <PageHeader title={m.title} />
        <GuideTabs value="competition" />
        <EmptyState icon="map" title={m.none} />
      </>
    );

  return (
    <>
      <PageHeader
        title={m.title}
        extra={
          <>
            {events.length < 2 && <span class="uma-muted">{event.name}</span>}
            {event.ended && <Badge>{m.ended}</Badge>}
          </>
        }
      />
      <GuideTabs value="competition" />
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
          <div class="guides-grid" role="list" aria-label={m.list} data-testid="guide-list">
            {shown.map((i) => (
              <div role="listitem" key={i.id}>
                <ImageCard
                  src={i.runner ? assetUrl('cards', i.runner.cardId, 112, ASSET_BASE) : undefined}
                  alt={runnerName(i) ?? title(i)}
                  title={title(i)}
                  subtitle={i.runner ? m.paces[i.group.pace] : m.presetCount(i.presets.length)}
                  size={112}
                  owned={i.runner ? ownership.hasCard(i.runner.cardId) : true}
                  selected={i.id === openId}
                  onClick={() => setOpenId(i.id === openId ? null : i.id)}
                />
              </div>
            ))}
          </div>
        )}
        {(links.length > 0 || scenarios.length > 0) && (
          <section class="guides-links" aria-label={m.links}>
            <h2 class="uma-muted">{m.links}</h2>
            <div class="guides-row">
              {links.map((l) => (
                <a
                  key={l.url}
                  class="guides-link"
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {l.label}
                  <Icon name="external" size={14} />
                </a>
              ))}
              {scenarios.map((s) => (
                <a
                  key={s.id}
                  class="guides-link"
                  href={s.source!}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {m.scenarioLink(s.name)}
                  <Icon name="external" size={14} />
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
      <GuideDrawer
        item={open}
        catalog={data.catalog}
        eventName={event.name}
        title={title}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}
