/** 내 이벤트 기록(TRN-10): 맞춘 기록 보기와 목록. 저장·고치기 대화상자는 `MyEventDialog.tsx` */
import { searchMyEvents, type MyEvent } from '@uma/domain/training';
import { Badge, Button, EmptyState, HelpIcon, IconButton, SearchInput } from '@uma/ui';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadTitleLookup, scenarios } from './data.ts';
import { m } from './messages.ts';
import { MyEventDialog } from './MyEventDialog.tsx';
import { deleteMyEvent, myEvents, myEventsInDataIds, notThisMyEvent } from './state.ts';

/** 내 기록으로 맞춘 이벤트: 저장한 선택지와 결과 문구 + '내 기록' 표시 */
export function MyEventView({ ev }: { ev: MyEvent }) {
  const [edit, setEdit] = useState(false);
  return (
    <div class="training-stack">
      <div class="training-bar">
        <strong>{ev.title}</strong>
        <Badge tone="accent">{m.myEvents.mine}</Badge>
        <span class="training-spacer" />
        <Button size="sm" variant="ghost" onClick={() => notThisMyEvent()}>
          {m.myEvents.notThis}
        </Button>
        <IconButton
          icon="sliders"
          size="sm"
          label={m.myEvents.edit}
          onClick={() => setEdit(true)}
        />
      </div>
      {ev.choices.length > 0 ? (
        <ul class="training-rows">
          {ev.choices.map((c, i) => (
            <li key={i} class="training-choice">
              <span class="training-choice__label">
                <strong>{c.label || m.helper.choice(i)}</strong>
                {ev.picked === i && <Badge tone="neutral">{m.myEvents.pickedBadge}</Badge>}
              </span>
              <span class="uma-muted">{c.result ?? '—'}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {ev.memo && <p class="uma-muted">{ev.memo}</p>}
      <MyEventDialog open={edit} edit={ev} onClose={() => setEdit(false)} />
    </div>
  );
}

/** 내 이벤트 기록 목록(검색·고치기·삭제). 기기에만 저장, 백업에 들어간다 */
export function MyEventsList() {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<MyEvent | null>(null);
  useEffect(() => void loadTitleLookup(), []);
  const list = useMemo(() => searchMyEvents(myEvents.value, q), [myEvents.value, q]);
  const inData = myEventsInDataIds.value;
  const scenarioName = (id: string | null) =>
    id ? (scenarios.value.find((s) => s.id === id)?.nameKo ?? id) : null;
  return (
    <section class="training-stack" aria-label={m.myEvents.list}>
      <div class="training-bar">
        <strong>{m.myEvents.list}</strong>
        <HelpIcon label={m.myEvents.privacy}>{m.myEvents.privacy}</HelpIcon>
        <span class="training-spacer" />
        <SearchInput value={q} onChange={setQ} label={m.myEvents.search} />
      </div>
      {list.length === 0 ? (
        <EmptyState icon="info" title={m.myEvents.empty} />
      ) : (
        <ul class="training-rows">
          {list.map((e) => (
            <li key={e.id} class="training-row">
              <span class="training-row__main uma-strong">{e.title}</span>
              {scenarioName(e.scenarioId) && (
                <Badge tone="neutral">{scenarioName(e.scenarioId)}</Badge>
              )}
              {inData.has(e.id) && <Badge tone="ok">{m.myEvents.inData}</Badge>}
              <span class="uma-muted">{m.myEvents.choices(e.choices.length)}</span>
              <IconButton
                icon="sliders"
                size="sm"
                label={`${e.title} ${m.myEvents.edit}`}
                onClick={() => setEdit(e)}
              />
              <IconButton
                icon="trash"
                size="sm"
                label={`${e.title} ${m.myEvents.delete}`}
                onClick={() => {
                  if (globalThis.confirm?.(m.myEvents.confirmDelete(e.title)) ?? true)
                    void deleteMyEvent(e.id);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <MyEventDialog open={edit !== null} edit={edit} onClose={() => setEdit(null)} />
    </section>
  );
}
