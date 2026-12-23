import { useEffect, useState } from 'preact/hooks';
import { navigate, usePlatform } from '@uma/runtime';
import { kstDate } from '@uma/core';
import type { FactorReroll } from '@uma/schema/factors';
import {
  Badge,
  Button,
  EmptyState,
  HelpIcon,
  PageHeader,
  Skeleton,
  Table,
  toast,
  type Column,
} from '@uma/ui';
import { deps, ensureCatalog } from '../state.ts';
import { createReroll } from './actions.ts';
import { rm } from './messages.ts';
import { REROLL_PATH } from './paths.ts';
import { RerollDetail } from './RerollDetail.tsx';
import { rerolls } from './state.ts';

/** 재획득 비교(FAC-11): 묶음 목록(`/factors/reroll`)과 묶음 하나(`/factors/reroll/<id>`) */
export function RerollPage({ id }: { id: string }) {
  useEffect(() => void ensureCatalog(), []);
  const list = rerolls.value;
  if (!list) return <Skeleton lines={5} />;
  if (!id) return <RerollList list={list} />;
  const reroll = list.find((r) => r.id === id);
  return reroll ? (
    <RerollDetail key={id} reroll={reroll} />
  ) : (
    <EmptyState
      icon="warning"
      title={rm.notFound}
      action={<Button onClick={() => navigate(REROLL_PATH)}>{rm.backToList}</Button>}
    />
  );
}

const columns: Column<FactorReroll>[] = [
  { key: 'name', header: rm.col.name, cell: (r) => <span class="uma-strong">{r.name}</span> },
  { key: 'rounds', header: rm.col.rounds, numeric: true, cell: (r) => r.rounds.length },
  {
    key: 'kept',
    header: rm.col.kept,
    cell: (r) =>
      r.keptRound === null ? (
        <span class="uma-muted">—</span>
      ) : (
        <Badge tone="accent">{rm.round(r.keptRound)}</Badge>
      ),
  },
  {
    key: 'updated',
    header: rm.col.updated,
    phone: 'hide',
    cell: (r) => kstDate(new Date(r.updatedAt)),
  },
];

function RerollList({ list }: { list: readonly FactorReroll[] }) {
  const [adding, setAdding] = useState(false);
  const add = async () => {
    if (adding) return;
    setAdding(true);
    try {
      navigate(`${REROLL_PATH}/${(await createReroll(deps(), rm.defaultName)).id}`);
    } catch (e) {
      toast.error((e as Error).message);
      setAdding(false);
    }
  };
  // 화면을 읽을 수 없는 곳(모바일 브라우저 등)에는 입구를 두지 않는다
  const readButton = usePlatform().capture && (
    <Button icon="screen" onClick={() => navigate('/import/live')}>
      {rm.read}
    </Button>
  );
  const addButton = (
    <Button variant="primary" icon="plus" disabled={adding} onClick={add}>
      {rm.add}
    </Button>
  );
  return (
    <div class="factors-page">
      <PageHeader
        title={rm.title}
        extra={<HelpIcon>{rm.help}</HelpIcon>}
        actions={
          <>
            <Button variant="ghost" icon="chevron-left" onClick={() => navigate('/factors')}>
              {rm.back}
            </Button>
            {list.length > 0 && (
              <>
                {readButton}
                {addButton}
              </>
            )}
          </>
        }
      />
      <Table
        columns={columns}
        rows={list}
        rowKey={(r) => r.id}
        caption={rm.title}
        onRowClick={(r) => navigate(`${REROLL_PATH}/${r.id}`)}
        empty={
          <EmptyState
            icon="star"
            title={rm.empty}
            action={
              <div class="factors-row">
                {readButton}
                {addButton}
              </div>
            }
          />
        }
      />
    </div>
  );
}
