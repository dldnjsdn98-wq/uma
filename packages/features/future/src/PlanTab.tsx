import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { PersistedValue } from '@uma/runtime';
import { ASSET_BASE, keyedStore } from '@uma/runtime';
import { assetUrl } from '@uma/assets';
import { createId } from '@uma/core';
import { RESOURCE_KEYS, isZero } from '@uma/domain/income';
import {
  EMPTY_PLAN,
  balanceSeries,
  type BannerPlan,
  type PlanBanner,
} from '@uma/domain/future-plan';
import {
  Badge,
  Button,
  Chart,
  Collapsible,
  CourseRail,
  Drawer,
  EmptyState,
  Field,
  ImageCard,
  Input,
  Segmented,
  Stat,
  StatRow,
  Switch,
  Table,
  ThemeProvider,
  toast,
} from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { fmtDate, fmtDay, m } from './messages.ts';
import { loadPickupNames, pickupNames } from './data.ts';
import { ResourceBadges } from './rewards.tsx';
import type { ServerDates } from '@uma/schema/data';
import {
  bannerOdds,
  dateResolver,
  estimatedTip,
  incomeBefore,
  originalBanner,
  negativeRuns,
  pickupTitle,
  railMarkers,
  type FutureData,
  type PlanView,
} from './model.ts';
import { futureOverridesStore, type FutureOverride, type FuturePlan } from './store.ts';
import { DateField, FieldGrid, NumberField } from './fields.tsx';
import { changedFields, editBannerId } from './overrides.ts';

/** a − b(일). 진행 중 픽업은 기준일 전에 시작하므로 그래프·레일 위치는 0에서 자른다 */
const days = (a: string, b: string) =>
  Math.max(0, Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));

export function PlanTab({
  data,
  plan,
  view,
  overrides,
}: {
  data: FutureData;
  plan: PersistedValue<FuturePlan>;
  view: PlanView;
  overrides: readonly FutureOverride[];
}) {
  const selected = useSignal<string | null>(null);
  const adding = useSignal(false);
  const { summary, projections, upcoming, base, horizon } = view;
  // '예상' 배지 툴팁(근거)용: 픽업 id → 원본 날짜
  const bannerDates = new Map(data.banners.items.map((b) => [b.id, b.dates]));
  const series = balanceSeries(base, plan.value.value.holdings, projections, view.entries, horizon);
  // 그래프는 주 단위로 줄인다
  const weekly = series.filter((_, i) => i % 7 === 0 || i === series.length - 1);
  const min = Math.min(...series.map((s) => s.value));
  const length = Math.max(1, days(horizon, base));
  // 잔액이 0보다 작은 날이 이어지는 구간(UI 점검 #06: 픽업마다 따로 그리면 레일이 빽빽해진다)
  const shortRanges = negativeRuns(series).map((r) => ({
    from: days(r.from, base),
    to: Math.min(length, days(r.to, base)),
    tone: 'danger' as const,
  }));

  const savePlan = (id: string, next: BannerPlan) =>
    void plan
      .update((c) => ({ ...c, plans: { ...c.plans, [id]: next } }))
      .catch(() => toast.error(m.actions.saveFailed));

  const sel = upcoming.find((b) => b.id === selected.value) ?? null;
  const names = pickupNames.value;
  // 폰 폭에서는 레일 라벨을 2개만(글자 폭 때문에)
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
  useEffect(() => {
    void loadPickupNames();
  }, []);

  if (!upcoming.length)
    return (
      <EmptyState
        icon="calendar"
        title={m.plan.empty}
        action={<Button onClick={() => (adding.value = true)}>{m.plan.addBanner}</Button>}
      />
    );

  return (
    <div class="future-stack">
      <StatRow>
        <Stat label={m.plan.income} value={m.n(summary.income.jewels)} unit={m.res.jewels} />
        <Stat label={m.plan.spend} value={m.n(summary.spend.jewels)} unit={m.res.jewels} />
        <Stat label={m.plan.final} value={m.n(summary.final.jewels)} unit={m.res.jewels} accent />
        <Stat label={m.plan.shortBanners} value={String(summary.shortBanners)} />
      </StatRow>
      <CourseRail
        label={m.plan.chartTitle}
        length={length}
        step={30}
        minLabelSpacing={110}
        format={(d) => {
          const date = new Date(Date.parse(base) + d * 86_400_000);
          return `${date.getUTCMonth() + 1}월`;
        }}
        // 켠 픽업·다음 픽업·잔액 부족만 표지, 라벨은 겹치지 않게 골라 단다(UI 점검 #06)
        markers={railMarkers(view, names, narrow ? 2 : 5)}
        ranges={shortRanges}
      />
      <Chart
        label={m.plan.chart(min)}
        labels={weekly.map((s) => fmtDay(s.date))}
        series={[{ name: m.plan.chartTitle, data: weekly.map((s) => s.value) }]}
        baseline={{ value: 0 }}
      />
      <ThemeProvider density="compact">
        <Table<PlanView['projections'][number]>
          caption={m.tabs.plan}
          rows={projections}
          rowKey={(p) => p.bannerId}
          selectedKey={selected.value}
          onRowClick={(p) => (selected.value = p.bannerId)}
          columns={[
            {
              key: 'name',
              header: m.plan.bannerName,
              cell: (p) => {
                const b = upcoming.find((x) => x.id === p.bannerId)!;
                const bp = view.plans[b.id]!;
                const short = Object.entries(p.shortfall);
                const odds = bannerOdds(
                  b,
                  bp,
                  p,
                  data.gachaRules,
                  view.options,
                  undefined,
                  ownership,
                );
                return (
                  <span class="future-pickup" data-testid="future-banner-row">
                    <PickupThumbs banner={b} />
                    <span class="future-cell">
                      <strong title={b.name}>{pickupTitle(b, names)}</strong>
                      <span class="future-badges">
                        {p.daysUntil > 0 ? (
                          <Badge tone="ok">{m.plan.ongoing(b.end, base)}</Badge>
                        ) : (
                          <Badge>{m.plan.dDay(-p.daysUntil)}</Badge>
                        )}
                        {b.estimated && (
                          <Badge
                            tone="warn"
                            icon="info"
                            title={estimatedTip(bannerDates.get(b.id))}
                          >
                            {m.badge.estimated}
                          </Badge>
                        )}
                        {b.freePulls > 0 && <Badge tone="accent">{m.plan.free(b.freePulls)}</Badge>}
                        {bp.pull && (
                          <Badge tone="ok" icon="check">
                            {m.plan.pull}
                          </Badge>
                        )}
                        {short.length > 0 && (
                          <Badge tone="danger" icon="warning">
                            {short
                              .map(([k, v]) =>
                                m.plan.shortBy(v!, m.resShort[k as keyof typeof m.resShort]),
                              )
                              .join(', ')}
                          </Badge>
                        )}
                      </span>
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
              },
            },
            {
              key: 'start',
              header: m.plan.start,
              // 폰: 이름 아래 둘째 줄로(UI 점검 #05)
              phone: { under: 'name', label: true },
              sortValue: (p) => p.start,
              cell: (p) => fmtDate(p.start, base),
            },
            ...RESOURCE_KEYS.map((k) => ({
              key: k,
              header: m.resShort[k],
              numeric: true,
              // 폰: 쥬얼만 열로 두고 티켓·조각은 이름 아래로(상세 드로어에도 있다)
              ...(k === 'jewels' ? {} : { phone: { under: 'name', label: true } as const }),
              cell: (p: PlanView['projections'][number]) =>
                p.after[k] < 0 ? <Badge tone="danger">{m.n(p.after[k])}</Badge> : m.n(p.after[k]),
            })),
          ]}
        />
      </ThemeProvider>
      <div>
        <Button variant="ghost" icon="plus" onClick={() => (adding.value = true)}>
          {m.plan.addBanner}
        </Button>
      </div>
      {sel && (
        <PlanDrawer
          banner={sel}
          value={view.plans[sel.id] ?? { ...EMPTY_PLAN, pool: sel.kind }}
          projection={projections.find((p) => p.bannerId === sel.id)!}
          before={incomeBefore(view, sel.id)}
          shardsPerStone={data.gachaRules.shardsPerStone}
          overrides={overrides}
          original={originalBanner(data, overrides, dateResolver(data), sel.id)}
          dates={bannerDates.get(sel.id)}
          onChange={(v) => savePlan(sel.id, v)}
          onClose={() => (selected.value = null)}
        />
      )}
      <AddBannerDrawer open={adding.value} onClose={() => (adding.value = false)} />
    </div>
  );
}

function PlanDrawer(props: {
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
  const set = (patch: Partial<BannerPlan>) => onChange({ ...v, ...patch });
  const hide = async () => {
    // 내가 추가한 픽업도 지우지 않고 숨긴다(내가 바꾼 항목에서 되돌리거나 지운다)
    const store = keyedStore(futureOverridesStore);
    const id = createId('hide-');
    await store.put(id, { id, kind: 'hide', target: banner.id });
    toast.show(m.actions.hidden);
    props.onClose();
  };
  return (
    <Drawer
      open
      onClose={props.onClose}
      title={pickupTitle(banner, pickupNames.value)}
      titleExtra={
        banner.estimated ? (
          <Badge tone="warn" title={estimatedTip(props.dates)}>
            {m.badge.estimated}
          </Badge>
        ) : undefined
      }
      footer={
        <Button variant="ghost" icon="trash" onClick={hide}>
          {m.actions.hide}
        </Button>
      }
    >
      <div class="future-stack">
        <PickupTargets banner={banner} />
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
          items={[
            { value: 'chara', label: m.plan.poolChara },
            { value: 'support', label: m.plan.poolSupport },
            { value: 'both', label: m.plan.poolBoth },
          ]}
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
        {props.before && (
          <>
            <h3 class="future-subhead">{m.reward.between}</h3>
            <Table
              caption={m.reward.between}
              rows={[
                ...(isZero(props.before.daily)
                  ? []
                  : [
                      {
                        key: 'daily',
                        date: '',
                        name: m.reward.daily,
                        reward: props.before.daily,
                        rankBased: false,
                      },
                    ]),
                ...props.before.items.map((e, i) => ({
                  key: `${e.sourceId}-${e.date}-${i}`,
                  date: e.date,
                  name: e.name,
                  reward: e.reward,
                  rankBased: e.rankBased ?? false,
                })),
              ]}
              rowKey={(r) => r.key}
              columns={[
                {
                  key: 'date',
                  header: m.income.date,
                  cell: (r) => (r.date ? fmtDate(r.date, props.projection.start) : ''),
                },
                { key: 'name', header: m.income.itemName, cell: (r) => r.name },
                {
                  key: 'reward',
                  header: m.events.reward,
                  cell: (r) => <ResourceBadges reward={r.reward} rankBased={r.rankBased} />,
                },
              ]}
              empty={<Badge>{m.income.empty}</Badge>}
            />
          </>
        )}
      </div>
    </Drawer>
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

/** 픽업 고치기(FUT-03): 기간·무료 연차·메모. 데이터 픽업은 'editBanner', 내가 추가한 픽업은 그대로 고친다 */
function BannerEditor({
  banner,
  original,
  overrides,
}: {
  banner: PlanBanner;
  original: PlanBanner | null;
  overrides: readonly FutureOverride[];
}) {
  const own = overrides.find((o) => o.kind === 'banner' && o.id === banner.id);
  const existing = overrides.find((o) => o.kind === 'editBanner' && o.target === banner.id);
  const start = useSignal<string | null>(banner.start);
  const end = useSignal<string | null>(banner.end);
  const free = useSignal<number | null>(banner.freePulls);
  const note = useSignal(banner.note ?? '');
  const store = keyedStore(futureOverridesStore);
  const invalid = !start.value || (end.value !== null && end.value < start.value);
  const run = (fn: () => Promise<unknown>, msg: string) =>
    void fn()
      .then(() => toast.show(msg))
      .catch(() => toast.error(m.actions.saveFailed));
  const save = () => {
    if (invalid) return;
    const trimmed = note.value.trim().slice(0, 200);
    if (own?.kind === 'banner')
      run(
        () =>
          store.put(own.id, {
            ...own,
            start: start.value!,
            end: end.value,
            freePulls: free.value ?? 0,
            ...(trimmed ? { note: trimmed } : { note: undefined }),
          }),
        m.actions.saved,
      );
    else {
      // 바꾼 필드만 저장한다. 메모만 고쳐도 시작일을 넣으면 예상일이 확정일로 굳는다
      const form = {
        start: start.value!,
        end: end.value,
        freePulls: free.value ?? 0,
        note: trimmed,
      };
      const patch = original
        ? changedFields(
            {
              start: original.start,
              end: original.end,
              freePulls: original.freePulls,
              note: original.note ?? '',
            },
            form,
          )
        : form;
      if (!Object.keys(patch).length)
        run(() => (existing ? store.delete(existing.id) : Promise.resolve()), m.actions.saved);
      else
        run(
          () =>
            // 옛 id로 저장된 고치기(픽업 id 변경 전)가 있으면 그 기록을 고친다
            store.put(existing?.id ?? editBannerId(banner.id), {
              id: existing?.id ?? editBannerId(banner.id),
              kind: 'editBanner',
              target: banner.id,
              ...patch,
            }),
          m.actions.saved,
        );
    }
  };
  return (
    <Collapsible title={m.overrides.edit}>
      <div class="future-stack" data-testid="future-banner-edit">
        <FieldGrid>
          <DateField label={m.plan.start} value={start.value} onChange={(v) => (start.value = v)} />
          <DateField label={m.plan.end} value={end.value} onChange={(v) => (end.value = v)} />
          <NumberField
            label={m.plan.freeLabel}
            value={free.value}
            max={300}
            onChange={(v) => (free.value = v)}
          />
        </FieldGrid>
        <Field label={m.plan.note}>
          {(id) => (
            <Input id={id} value={note.value} maxLength={200} onChange={(v) => (note.value = v)} />
          )}
        </Field>
        <div class="future-inline">
          <Button icon="check" disabled={invalid} onClick={save}>
            {m.actions.save}
          </Button>
          {existing && (
            <Button
              variant="ghost"
              onClick={() => run(() => store.delete(existing.id), m.overrides.undone)}
            >
              {m.actions.restore}
            </Button>
          )}
        </div>
      </div>
    </Collapsible>
  );
}

function AddBannerDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const name = useSignal('');
  const start = useSignal<string | null>(null);
  const end = useSignal<string | null>(null);
  const kind = useSignal<'chara' | 'support' | 'both'>('chara');
  const free = useSignal<number | null>(0);
  const note = useSignal('');
  const save = async () => {
    if (!name.value.trim() || !start.value) return;
    const id = createId('user-banner-');
    await keyedStore(futureOverridesStore).put(id, {
      id,
      kind: 'banner',
      name: name.value.trim().slice(0, 80),
      start: start.value,
      end: end.value,
      bannerKind: kind.value,
      freePulls: free.value ?? 0,
      ...(note.value.trim() ? { note: note.value.trim().slice(0, 200) } : {}),
    });
    toast.success(m.actions.added);
    name.value = '';
    note.value = '';
    onClose();
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={m.plan.addBanner}
      footer={
        <Button
          variant="primary"
          icon="plus"
          onClick={save}
          disabled={!name.value.trim() || !start.value}
        >
          {m.actions.add}
        </Button>
      }
    >
      <div class="future-stack">
        <Field label={m.plan.bannerName}>
          {(id) => (
            <Input id={id} value={name.value} maxLength={80} onChange={(v) => (name.value = v)} />
          )}
        </Field>
        <FieldGrid>
          <DateField label={m.plan.start} value={start.value} onChange={(v) => (start.value = v)} />
          <DateField label={m.plan.end} value={end.value} onChange={(v) => (end.value = v)} />
        </FieldGrid>
        <Segmented
          label={m.plan.kind}
          value={kind.value}
          onChange={(v) => (kind.value = v)}
          items={[
            { value: 'chara', label: m.plan.poolChara },
            { value: 'support', label: m.plan.poolSupport },
            { value: 'both', label: m.plan.poolBoth },
          ]}
        />
        <NumberField
          label={m.plan.freeLabel}
          value={free.value}
          max={300}
          onChange={(v) => (free.value = v)}
        />
        <Field label={m.plan.note}>
          {(id) => (
            <Input id={id} value={note.value} maxLength={200} onChange={(v) => (note.value = v)} />
          )}
        </Field>
      </div>
    </Drawer>
  );
}
