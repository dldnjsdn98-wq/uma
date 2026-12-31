/** 실시간 인식 공통 검토 패널(CAP-07): 대상 탭, "보유에 없던" 거르기, 행 목록, 반영 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { navigate } from '@uma/runtime';
import { Button, Chip, EmptyState, HelpIcon, Panel, Tabs, toast } from '@uma/ui';
import {
  factorGroups,
  isIncluded,
  isNewRow,
  pickAll,
  rowsOf,
  type LiveTarget,
} from './live-review.ts';
import { FactorGroupView } from './FactorGroupView.tsx';
import { OwnRowView } from './LiveRows.tsx';
import { applyLive, applying } from './live-apply.ts';
import { changes, live, newCounts, ownedNow, resetLive, summary } from './live-state.ts';
import { m } from './messages.ts';

const TARGETS = ['cards', 'supports', 'factors'] as const;

/** 보고 있는 탭. 지금 탭이 비었고 새 종류 후보가 처음 들어오면 그 탭을 연다 */
function useReviewTab(counts: Record<LiveTarget, number>) {
  const [tab, setTab] = useState<LiveTarget>('cards');
  const prev = useRef(counts);
  useEffect(() => {
    const p = prev.current;
    if (!counts[tab]) {
      const first = TARGETS.find((t) => counts[t] && !p[t]);
      if (first) setTab(first);
    }
    prev.current = counts;
  });
  return [tab, setTab] as const;
}

/** 반영 전 요약과 [비우기]·[반영] */
function ReviewFoot({ empty }: { empty: boolean }) {
  const sum = summary.value;
  const total = sum.cards + sum.supports + sum.factors;
  const doApply = async () => {
    const r = await applyLive(TARGETS);
    if (!r.text) return;
    const id = r.created?.[0];
    const open = id && {
      duration: 8000,
      action: { label: m.live.openFactors, onClick: () => navigate(`/factors/${id}`) },
    };
    (r.ok ? toast.success : toast.error)(r.text, open || {});
  };
  return (
    <div class="import-results__foot">
      <span>
        {changes.value && total
          ? m.live.changes(changes.value.added, changes.value.limitBreaks, changes.value.factors)
          : m.live.summary(sum.cards, sum.supports, sum.limitBreaks, sum.factors)}
      </span>
      <span class="import-spacer" />
      <Button size="sm" variant="ghost" onClick={resetLive} disabled={empty}>
        {m.live.reset}
      </Button>
      <Button
        variant="primary"
        icon="check"
        loading={applying.value}
        disabled={!total}
        onClick={() => void doApply()}
      >
        {total ? m.live.applyN(total) : m.live.apply}
      </Button>
    </div>
  );
}

export function LiveReviewPanel() {
  const [onlyNew, setOnlyNew] = useState(false);
  const s = live.value;
  const own = { cards: rowsOf(s, 'cards'), supports: rowsOf(s, 'supports') };
  const groups = factorGroups(s);
  const counts = {
    cards: own.cards.length,
    supports: own.supports.length,
    // 담지 않은 계승 근원은 세지 않는다
    factors: groups
      .filter((g) => g.role !== 'ancestor' || isIncluded(s, g.rows[0]!.owner))
      .reduce((n, g) => n + g.rows.length, 0),
  };
  const [tab, setTab] = useReviewTab(counts);
  const owned = ownedNow.value;
  const fresh = tab === 'factors' ? null : (newCounts.value?.[tab] ?? null);
  const filterNew = onlyNew && !!owned && !!fresh?.kinds;
  const rows =
    tab === 'factors'
      ? groups.map((g) => <FactorGroupView key={g.id} group={g} />)
      : own[tab]
          .filter((r) => !filterNew || !owned || isNewRow(r, owned))
          .map((r) => <OwnRowView key={r.key} row={r} target={tab} />);
  return (
    <Panel class="import-results" padded={false}>
      <div class="import-results__bar">
        <Tabs<LiveTarget>
          label={m.review.title}
          value={tab}
          onChange={setTab}
          items={TARGETS.map((t) => ({ value: t, label: `${m.live.tabs[t]} ${counts[t]}` }))}
        />
        {fresh && fresh.kinds > 0 && (
          <>
            <Chip icon="filter" selected={filterNew} onClick={() => setOnlyNew(!filterNew)}>
              {m.live.newKinds(fresh.kinds, fresh.picked)}
            </Chip>
            <HelpIcon>{m.live.newHelp(fresh.hidden)}</HelpIcon>
          </>
        )}
        <span class="import-spacer" />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => (live.value = pickAll(live.value, tab, true))}
        >
          {m.review.selectAll}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => (live.value = pickAll(live.value, tab, false))}
        >
          {m.review.selectNone}
        </Button>
        <HelpIcon>{tab === 'supports' ? m.live.lbHelp : m.review.help}</HelpIcon>
      </div>
      {rows.length ? (
        <div class="import-results__list">{rows}</div>
      ) : (
        <EmptyState icon="search" title={m.live.empty} />
      )}
      <ReviewFoot empty={!s.own.size && !s.factors.size} />
    </Panel>
  );
}
