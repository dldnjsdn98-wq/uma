import { useState } from 'preact/hooks';
import { kstDate } from '@uma/core';
import { Button, Dialog, EmptyState, Field, Input, toast } from '@uma/ui';
import { commit, store, withinLimit } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import { SLOT_MAX } from './store.ts';

/** 저장 슬롯(PLN-12): 이름 붙인 트리·설정 스냅샷. 불러오기는 되돌릴 수 있다 */
export function SlotsDialog({
  ctx,
  open,
  onClose,
}: {
  ctx: PlannerCtx;
  open: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const slot = {
      id: `slot-${Date.now().toString(36)}`,
      name: name.trim() || `${m.slots.title} ${ctx.state.slots.length + 1}`,
      created: new Date().toISOString(),
      draft: [...ctx.state.draft],
      settings: { ...ctx.state.settings },
    };
    setSaving(true);
    const saved = await store((s) => ({
      slots: withinLimit([slot, ...s.slots], SLOT_MAX, m.slots.full),
    }));
    setSaving(false);
    if (!saved) return;
    setName((n) => (n === name ? '' : n)); // 그사이 이어 친 이름은 남긴다
    toast.success(m.slots.saved);
  };
  return (
    <Dialog open={open} onClose={onClose} title={m.slots.title}>
      <div class="pln-stack">
        <div class="pln-row">
          <Field label={m.slots.name}>
            {(id) => <Input id={id} value={name} maxLength={80} onChange={setName} />}
          </Field>
          <Button variant="primary" disabled={saving} onClick={() => void save()}>
            {m.actions.save}
          </Button>
        </div>
        {ctx.state.slots.length === 0 ? (
          <EmptyState icon="archive" title={m.slots.empty} />
        ) : (
          <ul class="pln-lines">
            {ctx.state.slots.map((s) => (
              <li key={s.id} class="pln-line">
                <span>{s.name}</span>
                <small>{kstDate(new Date(s.created))}</small>
                <div class="pln-line__end">
                  <Button
                    size="sm"
                    onClick={() => {
                      void commit(() => ({
                        draft: [...s.draft],
                        settings: { ...s.settings },
                        base: null,
                      }));
                      onClose();
                    }}
                  >
                    {m.actions.load}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="trash"
                    onClick={() =>
                      void store((st) => ({ slots: st.slots.filter((x) => x.id !== s.id) }))
                    }
                  >
                    {m.actions.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
