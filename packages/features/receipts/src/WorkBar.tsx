import { signal } from '@preact/signals';
import { Badge, Button, Dialog, HelpIcon, IconButton, Segmented, Select } from '@uma/ui';
import { newWork, openWork, setMode } from './actions.ts';
import { m } from './messages.ts';
import { deps, ensureWork, removeWork, works } from './state.ts';
import type { Work, WorkEntry } from './store.ts';
import { running, save } from './view-state.ts';

const KST = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const confirmDelete = signal(false);

/** 하는 일이 있는 조작만 보인다: 작업이 하나뿐이고 비었으면 목록·새 작업·삭제·순서를 숨긴다 */
export function WorkBar({ work }: { work: WorkEntry }) {
  const list = works.value;
  const busy = !!running.value;
  const empty = work.value.entries.length === 0;
  const many = list.length > 1;
  if (!many && empty && !work.value.link) return null;
  return (
    <div class="receipts-bar">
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
      {work.value.link && (
        <span class="receipts-bar__badge">
          <Badge tone="accent">
            {work.value.link.individualName
              ? m.works.individual(work.value.link.individualName)
              : m.works.linked}
          </Badge>
          <HelpIcon>{m.works.linkedHelp}</HelpIcon>
        </span>
      )}
      {(!empty || many) && (
        <>
          <Button size="sm" icon="plus" disabled={busy} onClick={() => save(newWork(deps()))}>
            {m.works.new}
          </Button>
          <IconButton
            icon="trash"
            size="sm"
            label={m.works.delete}
            disabled={busy}
            onClick={() => (confirmDelete.value = true)}
          />
        </>
      )}
      <span class="receipts-spacer" />
      {!empty && (
        <>
          <Segmented<Work['mode']>
            label={m.mode.label}
            value={work.value.mode}
            onChange={(mode) => save(setMode(deps(), work.id, mode))}
            items={[
              { value: 'auto', label: m.mode.auto, disabled: busy },
              { value: 'manual', label: m.mode.manual, disabled: busy },
            ]}
          />
          <HelpIcon>{m.modeHelp}</HelpIcon>
        </>
      )}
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
    </div>
  );
}
