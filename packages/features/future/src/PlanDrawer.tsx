/** 픽업 상세 드로어(FUT-03·04): 대상 카드, 고치기, 사용 계획, 잔액, 픽업 전 수입 */
import { ASSET_BASE, keyedStore } from '@uma/runtime';
import { assetUrl } from '@uma/assets';
import { createId } from '@uma/core';
import { RESOURCE_KEYS, isZero } from '@uma/domain/income';
import type { BannerPlan, PlanBanner } from '@uma/domain/future-plan';
import type { ServerDates } from '@uma/schema/data';
import { Badge, Button, Collapsible, Drawer, ImageCard, Segmented, Switch, Table } from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { keepDates } from './keep-dates.tsx';
import { fmtDate, m } from './messages.ts';
import { pickupNames } from './data.ts';
import { ResourceBadges } from './rewards.tsx';
import { estimatedTip, pickupTitle, type PlanView, type incomeBefore } from './model.ts';
import { futureOverridesStore, type FutureOverride } from './store.ts';
import { FieldGrid, NumberField, POOL_ITEMS_WITH_BOTH } from './fields.tsx';
import { BannerEditor } from './BannerForms.tsx';
import { Opinions } from './Opinions.tsx';
import { notifySaved } from './override-actions.ts';

export function PlanDrawer(props: {
  banner: PlanBanner;
  value: BannerPlan;
  projection: PlanView['projections'][number];
  before: ReturnType<typeof incomeBefore>;
  shardsPerStone: number;
  overrides: readonly FutureOverride[];
  /** 고치기 전 픽업(바뀐 필드만 저장하려고 비교) */
  original: PlanBanner | null;
  /** 원본 날짜(예상일 근거 툴팁). 사용자가 추가한 픽업은 없음 */
  dates: ServerDates | undefined;
  onChange: (v: BannerPlan) => void;
  onClose: () => void;
}) {
  const { banner, value: v, projection: p, onChange } = props;
  const title = pickupTitle(banner, pickupNames.value);
  const set = (patch: Partial<BannerPlan>) => onChange({ ...v, ...patch });
  const hide = () => {
    // 내가 추가한 픽업도 지우지 않고 숨긴다(내가 바꾼 항목에서 되돌리거나 지운다)
    const store = keyedStore(futureOverridesStore);
    const id = createId('hide-');
    notifySaved(
      store.put(id, { id, kind: 'hide', target: banner.id }),
      m.actions.hidden,
      props.onClose,
    );
  };
  return (
    <Drawer
      open
      onClose={props.onClose}
      title={title}
      titleExtra={banner.estimated ? <Badge tone="warn">{m.badge.estimated}</Badge> : undefined}
      footer={
        <Button variant="ghost" icon="trash" onClick={hide}>
          {m.actions.hide}
        </Button>
      }
    >
      <div class="future-stack">
        <PickupTargets banner={banner} />
        {(title !== banner.name || banner.estimated) && (
          <dl class="future-dl">
            {title !== banner.name && (
              <>
                <dt>{m.plan.originalName}</dt>
                <dd>{banner.name}</dd>
              </>
            )}
            {banner.estimated && (
              <>
                <dt>{m.badge.basis}</dt>
                <dd>{estimatedTip(props.dates)}</dd>
              </>
            )}
          </dl>
        )}
        <Opinions target={{ kind: 'banner', id: banner.id }} />
        <BannerEditor
          // 저장·되돌리기로 값이 바뀌면 입력칸을 새 값으로 다시 채운다
          key={[banner.id, banner.start, banner.end, banner.freePulls, banner.note].join('|')}
          banner={banner}
          original={props.original}
          overrides={props.overrides}
        />
        <Switch label={m.plan.pull} checked={v.pull} onChange={(pull) => set({ pull })} />
        <Segmented
          label={m.plan.pool}
          value={v.pool}
          onChange={(pool) => set({ pool })}
          items={POOL_ITEMS_WITH_BOTH}
        />
        <FieldGrid>
          <NumberField
            label={m.plan.useChar}
            value={v.useCharTickets}
            testId="future-use-char"
            onChange={(x) => set({ useCharTickets: x ?? 0 })}
          />
          <NumberField
            label={m.plan.useSupport}
            value={v.useSupportTickets}
            onChange={(x) => set({ useSupportTickets: x ?? 0 })}
          />
          <NumberField
            label={m.plan.extra}
            help={m.plan.extraHelp}
            value={v.extraJewels}
            onChange={(x) => set({ extraJewels: x ?? 0 })}
          />
          <NumberField
            label={m.plan.stones}
            help={m.plan.stonesHelp(props.shardsPerStone)}
            value={v.useStones}
            max={10}
            onChange={(x) => set({ useStones: x ?? 0 })}
          />
        </FieldGrid>
        <Collapsible title={m.plan.override}>
          <FieldGrid>
            <NumberField
              label={m.plan.override}
              help={m.plan.overrideHelp}
              allowEmpty
              value={v.jewelsOverride}
              onChange={(x) => set({ jewelsOverride: x })}
            />
            <NumberField
              label={m.plan.targetLb}
              value={v.targetLimitBreak}
              max={4}
              onChange={(x) => set({ targetLimitBreak: x ?? 4 })}
            />
            <NumberField
              label={m.plan.ownedLb}
              help={m.plan.ownedLbHelp}
              allowEmpty
              value={v.ownedLimitBreak ?? null}
              max={4}
              onChange={(x) => set({ ownedLimitBreak: x })}
            />
          </FieldGrid>
        </Collapsible>
        <Table
          caption={m.plan.available}
          rows={RESOURCE_KEYS.map((k) => ({ k, a: p.available[k], b: p.after[k] }))}
          rowKey={(r) => r.k}
          columns={[
            { key: 'k', header: '', cell: (r) => m.res[r.k] },
            { key: 'a', header: m.plan.available, numeric: true, cell: (r) => m.n(r.a) },
            {
              key: 'b',
              header: m.plan.after,
              numeric: true,
              cell: (r) => (r.b < 0 ? <Badge tone="danger">{m.n(r.b)}</Badge> : m.n(r.b)),
            },
          ]}
        />
        <Badge>{m.plan.planned(p.spend.jewels)}</Badge>
        {props.before && <IncomeBefore before={props.before} start={p.start} />}
      </div>
    </Drawer>
  );
}

/** 직전 픽업부터 이 픽업까지 들어오는 수입(FUT-04). 매일 수입은 한 줄로 묶는다 */
function IncomeBefore({
  before,
  start,
}: {
  before: NonNullable<ReturnType<typeof incomeBefore>>;
  /** 픽업 시작일(날짜 표시 기준) */
  start: string;
}) {
  const rows = before.items.map((e, i) => ({
    key: `${e.sourceId}-${e.date}-${i}`,
    date: e.date,
    name: e.name,
    reward: e.reward,
    rankBased: e.rankBased ?? false,
  }));
  if (!isZero(before.daily))
    rows.unshift({
      key: 'daily',
      date: '',
      name: m.reward.daily,
      reward: before.daily,
      rankBased: false,
    });
  return (
    <>
      <h3 class="future-subhead">{m.reward.between}</h3>
      <Table
        caption={m.reward.between}
        rows={rows}
        rowKey={(r) => r.key}
        columns={[
          {
            key: 'date',
            header: m.income.date,
            cell: (r) => (r.date ? keepDates(fmtDate(r.date, start)) : ''),
          },
          {
            key: 'name',
            header: m.income.itemName,
            cell: (r) => <span class="future-cell">{r.name}</span>,
          },
          {
            key: 'reward',
            header: m.events.reward,
            // 폰: 이름 아래로(이름을 붙인 보상이 옆으로 넘치지 않게)
            phone: { under: 'name' },
            cell: (r) => <ResourceBadges reward={r.reward} rankBased={r.rankBased} named />,
          },
        ]}
        empty={<Badge>{m.income.empty}</Badge>}
      />
    </>
  );
}

/** 픽업 대상 카드 이미지와 메모(FUT-03). 보유 여부·서포트 돌파는 보유 목록 selector로 읽는다. */
function PickupTargets({ banner }: { banner: PlanBanner }) {
  const cards = banner.targets?.cards ?? [];
  const supports = banner.targets?.supports ?? [];
  if (!cards.length && !supports.length && !banner.note) return null;
  const alt = (i: number) => m.plan.targetAlt(banner.name, i + 1);
  return (
    <section class="future-stack" aria-label={m.plan.targets} data-testid="future-pickup">
      {(cards.length > 0 || supports.length > 0) && (
        <div class="future-inline">
          {cards.map((id, i) => (
            <ImageCard
              key={`c${id}`}
              src={assetUrl('cards', id, 72, ASSET_BASE)}
              alt={alt(i)}
              size={72}
              owned={ownership.hasCard(id)}
            />
          ))}
          {supports.map((id, i) => (
            <ImageCard
              key={`s${id}`}
              src={assetUrl('supports', id, 72, ASSET_BASE)}
              alt={alt(cards.length + i)}
              size={72}
              ratio={0.75}
              owned={ownership.hasSupport(id)}
              limitBreak={ownership.supportLB(id)}
            />
          ))}
        </div>
      )}
      {banner.note && (
        <p class="future-note" data-testid="future-pickup-note">
          {banner.note}
        </p>
      )}
    </section>
  );
}
