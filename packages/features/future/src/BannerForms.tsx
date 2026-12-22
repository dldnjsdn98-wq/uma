/** 픽업 고치기·추가 입력(FUT-02·03) */
import { useSignal } from '@preact/signals';
import { createId } from '@uma/core';
import { keyedStore } from '@uma/runtime';
import type { PlanBanner } from '@uma/domain/future-plan';
import { Button, Collapsible, Drawer, Field, Input, Segmented, toast } from '@uma/ui';
import { m } from './messages.ts';
import { futureOverridesStore, type FutureOverride } from './store.ts';
import { DateField, FieldGrid, NumberField, POOL_ITEMS_WITH_BOTH } from './fields.tsx';
import { changedFields, editBannerId } from './overrides.ts';
import { notifySaved, saveEdit } from './override-actions.ts';

/** 픽업 고치기(FUT-03): 기간·무료 연차·메모. 데이터 픽업은 'editBanner', 내가 추가한 픽업은 그대로 고친다 */
export function BannerEditor({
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
  const save = () => {
    if (invalid) return;
    const trimmed = note.value.trim().slice(0, 200);
    if (own?.kind === 'banner') {
      const next: FutureOverride = {
        ...own,
        start: start.value!,
        end: end.value,
        freePulls: free.value ?? 0,
        ...(trimmed ? { note: trimmed } : { note: undefined }),
      };
      notifySaved(store.put(own.id, next), m.actions.saved);
      return;
    }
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
    notifySaved(
      saveEdit(existing, patch, {
        id: editBannerId(banner.id),
        kind: 'editBanner',
        target: banner.id,
        ...patch,
      }),
      m.actions.saved,
    );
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
              onClick={() => notifySaved(store.delete(existing.id), m.overrides.undone)}
            >
              {m.actions.restore}
            </Button>
          )}
        </div>
      </div>
    </Collapsible>
  );
}

export function AddBannerDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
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
          items={POOL_ITEMS_WITH_BOTH}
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
