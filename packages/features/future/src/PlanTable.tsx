/** 픽업 계획 표(FUT-04): 픽업마다 대상·상태 배지·확률과 남는 재화 */
import { ASSET_BASE } from '@uma/runtime';
import { assetUrl } from '@uma/assets';
import { RESOURCE_KEYS } from '@uma/domain/income';
import type { PlanBanner } from '@uma/domain/future-plan';
import { Badge, ImageCard, Table, ThemeProvider } from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { keepDates } from './keep-dates.tsx';
import { fmtDate, m } from './messages.ts';
import { pickupNames } from './data.ts';
import { EstimatedBadge, PhoneResources } from './rewards.tsx';
import { bannerOdds, pickupTitle, type FutureData, type PlanView } from './model.ts';

type Projection = PlanView['projections'][number];

export function PlanTable({
  data,
  view,
  selected,
  onSelect,
}: {
  data: FutureData;
  view: PlanView;
  selected: string | null;
  onSelect: (bannerId: string) => void;
}) {
  return (
    <ThemeProvider density="compact">
      <Table<Projection>
        caption={m.tabs.plan}
        rows={view.projections}
        rowKey={(p) => p.bannerId}
        selectedKey={selected}
        onRowClick={(p) => onSelect(p.bannerId)}
        columns={[
          {
            key: 'name',
            header: m.plan.bannerName,
            cell: (p) => <PickupCell data={data} view={view} projection={p} />,
          },
          {
            key: 'start',
            header: m.plan.start,
            // 폰: 이름 아래 둘째 줄로(UI 점검 #05)
            phone: { under: 'name', label: true },
            sortValue: (p) => p.start,
            cell: (p) => keepDates(fmtDate(p.start, view.base)),
          },
          ...RESOURCE_KEYS.map((k) => ({
            key: k,
            header: m.resShort[k],
            numeric: true,
            // 폰: 쥬얼만 열로 두고 티켓·조각은 이름 칸의 한 줄로(PhoneResources)
            ...(k === 'jewels' ? {} : { phone: 'hide' as const }),
            cell: (p: Projection) =>
              p.after[k] < 0 ? <Badge tone="danger">{m.n(p.after[k])}</Badge> : m.n(p.after[k]),
          })),
        ]}
      />
    </ThemeProvider>
  );
}

/** 이름 칸: 썸네일, 이름, 상태 배지(진행 중·예상·무료·뽑기·부족), 계획대로 뽑을 때 확률 */
function PickupCell({
  data,
  view,
  projection: p,
}: {
  data: FutureData;
  view: PlanView;
  projection: Projection;
}) {
  const b = view.upcoming.find((x) => x.id === p.bannerId)!;
  const plan = view.plans[b.id]!;
  const short = Object.entries(p.shortfall);
  const odds = bannerOdds(b, plan, p, data.gachaRules, view.options, undefined, ownership);
  return (
    <span class="future-pickup" data-testid="future-banner-row">
      <PickupThumbs banner={b} />
      <span class="future-cell">
        <strong title={b.name}>{pickupTitle(b, pickupNames.value)}</strong>
        <span class="future-badges">
          {p.daysUntil > 0 ? (
            <Badge tone="ok">{m.plan.ongoing(b.end, view.base)}</Badge>
          ) : (
            <Badge>{m.plan.dDay(-p.daysUntil)}</Badge>
          )}
          {b.estimated && (
            <EstimatedBadge
              icon="info"
              dates={data.banners.items.find((x) => x.id === b.id)?.dates}
            />
          )}
          {b.freePulls > 0 && <Badge tone="accent">{m.plan.free(b.freePulls)}</Badge>}
          {plan.pull && (
            <Badge tone="ok" icon="check">
              {m.plan.pull}
            </Badge>
          )}
          {short.length > 0 && (
            <Badge tone="danger" icon="warning">
              {short
                .map(([k, v]) => m.plan.shortBy(v!, m.resShort[k as keyof typeof m.resShort]))
                .join(', ')}
            </Badge>
          )}
        </span>
        <PhoneResources value={p.after} />
        {odds.length > 0 && (
          <small>
            {odds
              .map(
                (o) =>
                  `${o.pool === 'chara' ? m.plan.poolChara : m.plan.poolSupport} ${m.plan.ownedNote(o)}${m.plan.odds(o.one, o.target, o.copies)}`,
              )
              .join(', ')}
          </small>
        )}
      </span>
    </span>
  );
}

/** 픽업 표의 작은 대상 썸네일(최대 3장, UI 점검 #23). 미보유는 흐리게 */
function PickupThumbs({ banner }: { banner: PlanBanner }) {
  const cards = (banner.targets?.cards ?? []).map((id) => ({ id, kind: 'cards' as const }));
  const supports = (banner.targets?.supports ?? []).map((id) => ({
    id,
    kind: 'supports' as const,
  }));
  const list = [...cards, ...supports].slice(0, 3);
  if (!list.length) return null;
  const names = pickupNames.value;
  return (
    <span class="future-thumbs" aria-hidden="true">
      {list.map((t) => (
        <ImageCard
          key={`${t.kind}${t.id}`}
          src={assetUrl(t.kind, t.id, 32, ASSET_BASE)}
          alt={(t.kind === 'cards' ? names?.card(t.id) : names?.support(t.id)) ?? ''}
          size={32}
          ratio={t.kind === 'cards' ? 1 : 0.75}
          owned={t.kind === 'cards' ? ownership.hasCard(t.id) : ownership.hasSupport(t.id)}
        />
      ))}
    </span>
  );
}
