import type { FeaturePageProps } from '@uma/schema';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { features, navigate, todayKst } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Segmented, Skeleton, Stat, StatRow } from '@uma/ui';
import { CardsTab } from './CardsTab.tsx';
import { collectionData, collectionDataError, loadCollectionData } from './data.ts';
import { m } from './messages.ts';
import { owned } from './owned-state.ts';
import { collectionStats, SSR } from './ownership.ts';
import { listedCards, listedSupports } from './selectors.ts';
import { SupportsTab } from './SupportsTab.tsx';
import './collection.css';

type Tab = 'cards' | 'supports';

export default function CollectionPage({ subpath }: FeaturePageProps) {
  const tab: Tab = subpath === 'supports' ? 'supports' : 'cards';
  const data = collectionData.value;
  const error = collectionDataError.value;
  if (!data && !error) void loadCollectionData().catch(() => undefined);

  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  // 출시·출시(추정) + 보유한 카드는 '미출시 포함'과 관계없이 항상 보인다(DOM-08)
  const cards = data ? listedCards(data.catalog, { includeUpcoming, today }) : [];
  const supports = data ? listedSupports(data.catalog, { includeUpcoming, today }) : [];
  const stats = collectionStats(owned.value.value, {
    cards: cards.length,
    ssr: supports.filter((s) => s.rarity === SSR).length,
  });
  // 기능 id가 아니라 이동할 경로로 찾는다(가져오기 기능 id는 'imports')
  const canImport = features.value.some((f) => f.route === '/import');

  return (
    <>
      <PageHeader
        title={m.title}
        actions={
          canImport && (
            <Button icon="import" onClick={() => navigate('/import')}>
              {m.import}
            </Button>
          )
        }
      />
      <StatRow>
        <Stat
          label={m.stats.cards}
          value={stats.cardsOwned}
          unit={m.stats.unit(stats.cardsTotal)}
          help={m.stats.cardsHelp}
        />
        <Stat label={m.stats.ssr} value={stats.ssrOwned} unit={m.stats.unit(stats.ssrTotal)} />
        <Stat label={m.stats.full} value={stats.ssrFull} accent />
        <Stat label={m.stats.unset} value={stats.ssrUnset} />
      </StatRow>
      <div class="collection-tabs">
        <Segmented<Tab>
          label={m.tabs.label}
          value={tab}
          onChange={(t) => navigate(`/collection/${t}`, { replace: true })}
          items={[
            { value: 'cards', label: m.tabs.cards },
            { value: 'supports', label: m.tabs.supports },
          ]}
        />
      </div>
      {error && !data ? (
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={
            <Button onClick={() => void loadCollectionData().catch(() => undefined)}>
              {m.retry}
            </Button>
          }
        />
      ) : !data || !owned.loaded.value ? (
        <div class="collection-grid">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} height={112} width={112} />
          ))}
        </div>
      ) : tab === 'cards' ? (
        <CardsTab cards={cards} characters={data.catalog.characters} />
      ) : (
        <SupportsTab supports={supports} />
      )}
    </>
  );
}
