import { signal } from '@preact/signals';
import { Button, Dialog, HelpIcon, Select } from '@uma/ui';
import { newWork, openWork } from './actions.ts';
import { m } from './messages.ts';
import { deps, ensureWork, removeWork, works } from './state.ts';
import type { WorkEntry } from './store.ts';
import { running, save } from './view-state.ts';

const KST = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const confirmDelete = signal(false);

/**
 * 작업 고르기·새 작업·지우기. 자주 쓰지 않아 맨 아래에 둔다.
 * 하는 일이 있는 조작만 보인다: 작업이 하나뿐이고 비었으면 보이지 않는다
 */
export function WorkBar({ work }: { work: WorkEntry }) {
  const list = works.value;
  const busy = !!running.value;
  const many = list.length > 1;
  if (!many && work.value.entries.length === 0) return null;
  return (
    <section class="receipts-section" aria-labelledby="receipts-works">
      <div class="receipts-head">
        <h2 class="uma-heading" id="receipts-works">
          {m.works.label}
        </h2>
        {work.value.link && <HelpIcon>{m.works.linkedHelp}</HelpIcon>}
      </div>
      {many && (
        <Select
          label={m.works.label}
          value={work.id}
          disabled={busy}
          onChange={(id) => save(openWork(deps(), id))}
          options={list.map((w) => ({
            value: w.id,
            label: m.works.item(
              w.value.entries.length,
              KST.format(new Date(w.value.updatedAt)),
              !!w.value.link,
              w.value.link?.individualName,
            ),
          }))}
        />
      )}
      <div class="receipts-line">
        <Button icon="plus" disabled={busy} onClick={() => save(newWork(deps()))}>
          {m.works.new}
        </Button>
        <Button
          variant="ghost"
          icon="trash"
          disabled={busy}
          onClick={() => (confirmDelete.value = true)}
        >
          {m.works.delete}
        </Button>
      </div>
      <Dialog
        open={confirmDelete.value}
        onClose={() => (confirmDelete.value = false)}
        title={m.works.deleteTitle}
        size="sm"
        footer={
          <>
            <Button onClick={() => (confirmDelete.value = false)}>{m.works.keep}</Button>
            <Button
              variant="danger"
              onClick={() => {
                confirmDelete.value = false;
                save(removeWork(work.id).then(() => ensureWork()));
              }}
            >
              {m.works.deleteConfirm}
            </Button>
          </>
        }
      >
        {m.works.deleteBody(work.value.entries.length)}
      </Dialog>
    </section>
  );
}
