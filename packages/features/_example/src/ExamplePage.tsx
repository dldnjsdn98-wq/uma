import { useSignal } from '@preact/signals';
import type { FeaturePageProps } from '@uma/schema';
import { intents, navigate, persisted } from '@uma/runtime';
import {
  Badge,
  Button,
  Dialog,
  Field,
  Input,
  PageHeader,
  Pagination,
  Picker,
  ProgressBar,
  Table,
  Tabs,
  toast,
  type PickerOption,
} from '@uma/ui';
import { m } from './messages.ts';
import { memoStore } from './store.ts';
import './example.css';

const memo = persisted(memoStore);

type TabId = 'store' | 'intent' | 'components';

const OPTIONS: PickerOption[] = [
  { value: 'speed', label: m.types.speed, keywords: ['speed'] },
  { value: 'stamina', label: m.types.stamina, keywords: ['stamina'] },
  { value: 'power', label: m.types.power, keywords: ['power'] },
  { value: 'guts', label: m.types.guts, keywords: ['guts'] },
  { value: 'wit', label: m.types.wit, keywords: ['wisdom', 'wit'] },
];

function StoreDemo() {
  const memoValue = memo.value.value;
  const draft = useSignal<string | null>(null);
  const text = draft.value ?? memoValue.text;
  const save = async () => {
    try {
      await memo.set({ text, count: memoValue.count + 1, updatedAt: new Date().toISOString() });
      draft.value = null;
      toast.success(m.memo.saved);
    } catch {
      toast.error(m.memo.saveFailed);
    }
  };
  return (
    <div class="example-stack">
      <Field label={m.memo.label} help={m.memo.help}>
        {(id) => (
          <Input
            id={id}
            data-testid="memo-input"
            value={text}
            maxLength={500}
            onChange={(v) => (draft.value = v)}
          />
        )}
      </Field>
      <div class="example-row">
        <Button variant="primary" icon="check" onClick={save} disabled={!memo.loaded.value}>
          {m.memo.save}
        </Button>
        <Badge>{m.memo.count(memoValue.count)}</Badge>
        {memoValue.updatedAt && (
          <Badge tone="accent">{new Date(memoValue.updatedAt).toLocaleString('ko-KR')}</Badge>
        )}
      </div>
    </div>
  );
}

function IntentDemo() {
  const result = useSignal<string>('');
  return (
    <div class="example-row">
      <Button
        icon="activity"
        onClick={async () => {
          const r = await intents.send('_example.echo', { text: m.intent.greeting });
          result.value = `${r.text} (${r.at})`;
        }}
      >
        {m.intent.send}
      </Button>
      <span data-testid="echo-result">{result.value}</span>
    </div>
  );
}

function ComponentsDemo() {
  const c = m.components;
  const page = useSignal(1);
  const pick = useSignal<string | null>(null);
  const outer = useSignal(false);
  const inner = useSignal(false);
  const rows = OPTIONS.map((o, i) => ({ id: o.value, name: o.label, value: (i + 1) * 120 }));
  return (
    <div class="example-stack">
      <div class="example-row">
        <Button onClick={() => toast.show(c.toastSample)}>{c.toast}</Button>
        <Button onClick={() => toast.error(c.errorSample)}>{c.errorToast}</Button>
        <Button onClick={() => (outer.value = true)}>{c.dialog}</Button>
      </div>
      <Picker
        label={c.pickerLabel}
        options={OPTIONS}
        value={pick.value}
        onChange={(v) => (pick.value = v)}
      />
      <Table
        caption={c.tableCaption}
        columns={[
          { key: 'name', header: c.colName, sortValue: (r) => r.name },
          { key: 'value', header: c.colValue, numeric: true, sortValue: (r) => r.value },
        ]}
        rows={rows}
        rowKey={(r) => r.id}
      />
      <Pagination page={page.value} pageCount={12} onChange={(p) => (page.value = p)} />
      <ProgressBar label={c.progress} value={page.value} max={12} />
      <Dialog
        open={outer.value}
        onClose={() => (outer.value = false)}
        title={c.outerTitle}
        footer={<Button onClick={() => (inner.value = true)}>{c.openInner}</Button>}
      >
        {c.outerBody}
        <Dialog
          open={inner.value}
          onClose={() => (inner.value = false)}
          title={c.innerTitle}
          size="sm"
        >
          <Button variant="primary" onClick={() => (inner.value = false)}>
            {c.confirm}
          </Button>
        </Dialog>
      </Dialog>
    </div>
  );
}

export default function ExamplePage({ subpath }: FeaturePageProps) {
  const tab = (['store', 'intent', 'components'] as const).includes(subpath as TabId)
    ? (subpath as TabId)
    : 'store';
  return (
    <>
      <PageHeader
        title={m.title}
        actions={
          <Button variant="primary" icon="plus" onClick={() => toast.show(m.added)}>
            {m.add}
          </Button>
        }
      />
      <Tabs<TabId>
        label={m.tabs.label}
        value={tab}
        onChange={(t) => navigate(`/example/${t}`, { replace: true })}
        items={[
          { value: 'store', label: m.tabs.store, icon: 'download' },
          { value: 'intent', label: m.tabs.intent, icon: 'activity' },
          { value: 'components', label: m.tabs.components, icon: 'cards' },
        ]}
      >
        {tab === 'store' && <StoreDemo />}
        {tab === 'intent' && <IntentDemo />}
        {tab === 'components' && <ComponentsDemo />}
      </Tabs>
    </>
  );
}
