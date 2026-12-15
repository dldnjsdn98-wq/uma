import { keyedStore } from '@uma/runtime';
import { Badge, Collapsible, IconButton, Table, toast } from '@uma/ui';
import { m } from './messages.ts';
import type { FutureData } from './model.ts';
import { overrideRows, type OverrideRow } from './overrides.ts';
import { futureOverridesStore, type FutureOverride } from './store.ts';

const TONE = { hidden: 'neutral', edited: 'accent', added: 'ok' } as const;

/** 내가 바꾼 항목(숨김·고침·추가) 목록과 되돌리기(FUT-02) */
export function OverridesPanel({
  data,
  overrides,
}: {
  data: FutureData;
  overrides: readonly FutureOverride[];
}) {
  const rows = overrideRows(data, overrides);
  const undo = async (r: OverrideRow) => {
    try {
      await keyedStore(futureOverridesStore).delete(r.id);
      toast.show(m.overrides.undone);
    } catch {
      toast.error(m.actions.saveFailed);
    }
  };
  return (
    <Collapsible title={m.overrides.title(rows.length)}>
      <Table<OverrideRow>
        caption={m.overrides.title(rows.length)}
        rows={rows}
        rowKey={(r) => r.id}
        columns={[
          {
            key: 'kind',
            header: m.overrides.kind,
            width: '5rem',
            cell: (r) => <Badge tone={TONE[r.kind]}>{m.overrides.kinds[r.kind]}</Badge>,
          },
          { key: 'name', header: m.income.itemName, cell: (r) => r.name },
          {
            key: 'undo',
            header: '',
            width: '3rem',
            cell: (r) => (
              <IconButton
                icon={r.kind === 'added' ? 'trash' : 'close'}
                label={r.kind === 'added' ? m.overrides.remove : m.actions.restore}
                size="sm"
                onClick={() => void undo(r)}
              />
            ),
          },
        ]}
        empty={<Badge>{m.overrides.none}</Badge>}
      />
    </Collapsible>
  );
}
