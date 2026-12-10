import { useSignal } from '@preact/signals';
import type { FeaturePageProps } from '@uma/schema';
import { intents, navigate, persisted } from '@uma/runtime';
import {
  Badge,
  Button,
  Dialog,
  HelpIcon,
  PageHeader,
  Input,
  Pagination,
  Picker,
  ProgressBar,
  Table,
  Tabs,
  toast,
  type PickerOption,
} from '@uma/ui';
import { memoStore } from './store.ts';
import './example.css';

const memo = persisted(memoStore);

type TabId = 'store' | 'intent' | 'components';

const OPTIONS: PickerOption[] = [
  { value: 'speed', label: '스피드', keywords: ['speed'] },
  { value: 'stamina', label: '스태미나', keywords: ['stamina'] },
  { value: 'power', label: '파워', keywords: ['power'] },
  { value: 'guts', label: '근성', keywords: ['guts'] },
  { value: 'wit', label: '지능', keywords: ['wisdom', 'wit'] },
];

function StoreDemo() {
  const m = memo.value.value;
  const draft = useSignal<string | null>(null);
  const text = draft.value ?? m.text;
  const save = async () => {
    await memo.set({ text, count: m.count + 1, updatedAt: new Date().toISOString() });
    draft.value = null;
    toast.success('저장됨');
  };
  return (
    <div class="example-stack">
      <label class="example-field">
        <span>
          메모 <HelpIcon>새로고침해도 남습니다(store: _example.memo, v2).</HelpIcon>
        </span>
        <Input
          data-testid="memo-input"
          value={text}
          maxLength={500}
          onChange={(v) => (draft.value = v)}
        />
      </label>
      <div class="example-row">
        <Button variant="primary" icon="check" onClick={save} disabled={!memo.loaded.value}>
          저장
        </Button>
        <Badge>저장 {m.count}회</Badge>
        {m.updatedAt && <Badge tone="brass">{new Date(m.updatedAt).toLocaleString('ko-KR')}</Badge>}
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
          const r = await intents.send('_example.echo', { text: '안녕' });
          result.value = `${r.text} (${r.at})`;
        }}
      >
        _example.echo 보내기
      </Button>
      <span data-testid="echo-result">{result.value}</span>
    </div>
  );
}

function ComponentsDemo() {
  const page = useSignal(1);
  const pick = useSignal<string | null>(null);
  const outer = useSignal(false);
  const inner = useSignal(false);
  const rows = OPTIONS.map((o, i) => ({ id: o.value, name: o.label, value: (i + 1) * 120 }));
  return (
    <div class="example-stack">
      <div class="example-row">
        <Button onClick={() => toast.show('반영됨')}>토스트</Button>
        <Button onClick={() => toast.error('실패 예시')}>오류 토스트</Button>
        <Button onClick={() => (outer.value = true)}>대화상자</Button>
      </div>
      <Picker
        label="유형 선택"
        options={OPTIONS}
        value={pick.value}
        onChange={(v) => (pick.value = v)}
      />
      <Table
        caption="샘플 표"
        columns={[
          { key: 'name', header: '이름', sortValue: (r) => r.name },
          { key: 'value', header: '값', numeric: true, sortValue: (r) => r.value },
        ]}
        rows={rows}
        rowKey={(r) => r.id}
      />
      <Pagination page={page.value} pageCount={12} onChange={(p) => (page.value = p)} />
      <ProgressBar label="진행" value={page.value} max={12} />
      <Dialog
        open={outer.value}
        onClose={() => (outer.value = false)}
        title="바깥 대화상자"
        footer={<Button onClick={() => (inner.value = true)}>안쪽 열기</Button>}
      >
        ESC는 맨 위 대화상자만 닫습니다.
        <Dialog
          open={inner.value}
          onClose={() => (inner.value = false)}
          title="안쪽 대화상자"
          size="sm"
        >
          <Button variant="primary" onClick={() => (inner.value = false)}>
            확인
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
        title="샘플 기능"
        actions={
          <Button variant="primary" icon="plus" onClick={() => toast.show('샘플 동작')}>
            추가
          </Button>
        }
      />
      <Tabs<TabId>
        label="샘플"
        value={tab}
        onChange={(t) => navigate(`/example/${t}`, { replace: true })}
        items={[
          { value: 'store', label: '저장', icon: 'download' },
          { value: 'intent', label: 'intent', icon: 'activity' },
          { value: 'components', label: '컴포넌트', icon: 'cards' },
        ]}
      >
        {tab === 'store' && <StoreDemo />}
        {tab === 'intent' && <IntentDemo />}
        {tab === 'components' && <ComponentsDemo />}
      </Tabs>
    </>
  );
}
