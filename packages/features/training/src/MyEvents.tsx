import type { MyEvent, MyEventDraft } from '@uma/domain/training';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  Input,
  SearchInput,
  Select,
} from '@uma/ui';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { toast } from '@uma/ui';
import { MY_EVENT_LIMITS } from '@uma/domain/training';
import { searchMyEvents } from '@uma/domain/training';
import { loadTitleLookup, names, scenarios } from './data.ts';
import { m } from './messages.ts';
import {
  deleteMyEvent,
  myEvents,
  myEventsInDataIds,
  notThisMyEvent,
  saveMyEvent,
  saveNewMyEvent,
  state,
} from './state.ts';

const ownerValue = (o: MyEvent['owner']) => (o.kind === 'unknown' ? '' : `${o.kind}:${o.id ?? ''}`);
const ownerOf = (v: string): MyEvent['owner'] => {
  if (!v) return { kind: 'unknown', id: null };
  const [kind, id] = v.split(':') as [MyEvent['owner']['kind'], string];
  return { kind, id: id || null };
};

/** 출처 고르기: 모름·시나리오·지금 덱의 육성마·서포트(그 밖의 카드 id는 그대로 둔다) */
function ownerOptions(current: MyEvent['owner']) {
  const d = state.value.deck;
  const opts: { value: string; label: string }[] = [
    { value: '', label: m.myEvents.ownerUnknown },
    { value: 'scenario:', label: m.myEvents.ownerScenario },
  ];
  if (d.trainee)
    opts.push({ value: `chara:${d.trainee}`, label: names.card(d.trainee) ?? d.trainee });
  for (const id of d.supports)
    if (id) opts.push({ value: `support:${id}`, label: names.support(id) ?? id });
  const cur = ownerValue(current);
  if (cur && !opts.some((o) => o.value === cur))
    opts.push({
      value: cur,
      label:
        (current.kind === 'support'
          ? names.support(current.id ?? '')
          : names.card(current.id ?? '')) ??
        current.id ??
        cur,
    });
  return opts;
}

/**
 * 내 이벤트 기록 고치기·새로 저장(TRN-10). 새로 저장이면 draft(지금 이벤트의 제목·선택지·읽은 결과 문구)에서 시작한다.
 * 고른 선택지를 정하면 읽은 결과 문구를 그 선택지 결과 칸에 넣는다(비어 있을 때)
 */
export function MyEventDialog({
  open,
  draft,
  edit,
  onClose,
}: {
  open: boolean;
  draft?: MyEventDraft | null;
  edit?: MyEvent | null;
  onClose: () => void;
}) {
  const [ev, setEv] = useState<MyEvent | null>(null);
  const results = draft?.results ?? [];
  useEffect(() => {
    if (!open) return;
    if (edit) setEv(structuredClone(edit));
    else if (draft)
      setEv({
        id: '',
        title: draft.title,
        choices: draft.choices.map((c) => ({ ...c })),
        scenarioId: draft.scenarioId,
        owner: { ...draft.owner },
        trainee: draft.trainee,
        picked: null,
        memo: draft.choices.length === 0 ? draft.results.join(' / ') : '',
        savedAt: '',
        updatedAt: '',
      });
  }, [open]);
  if (!open || !ev) return null;
  const set = (p: Partial<MyEvent>) => setEv({ ...ev, ...p });
  const setChoice = (i: number, p: Partial<MyEvent['choices'][number]>) =>
    set({ choices: ev.choices.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const pick = (v: string) => {
    const picked = v === '' ? null : Number(v);
    const text = results.join(' / ');
    set({
      picked,
      choices: ev.choices.map((c, i) =>
        i === picked && text && !c.result ? { ...c, result: text } : c,
      ),
    });
  };
  const save = async () => {
    if (!ev.title.trim()) return;
    // 길이 자르기·빈 선택지 빼기·고른 선택지 번호 다시 맞추기는 저장 쪽(cleanMyEvent)이 한다
    try {
      if (edit) await saveMyEvent(ev);
      else await saveNewMyEvent(ev);
      onClose();
    } catch {
      toast.error(m.myEvents.saveFailed);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={edit ? m.myEvents.editTitle : m.myEvents.saveTitle}
      titleExtra={<HelpIcon label={m.myEvents.privacy}>{m.myEvents.privacy}</HelpIcon>}
      size="md"
      footer={
        <Button variant="primary" disabled={!ev.title.trim()} onClick={() => void save()}>
          {m.myEvents.save}
        </Button>
      }
    >
      <div class="training-form">
        <label class="training-form__row">
          <span>{m.myEvents.title}</span>
          <Input
            value={ev.title}
            maxLength={MY_EVENT_LIMITS.title}
            onChange={(v) => set({ title: v })}
          />
        </label>
        <label class="training-form__row">
          <span>{m.myEvents.owner}</span>
          <Select
            value={ownerValue(ev.owner)}
            onChange={(v) => set({ owner: ownerOf(v) })}
            options={ownerOptions(ev.owner)}
          />
        </label>
        <label class="training-form__row">
          <span>{m.deck.scenario}</span>
          <Select
            value={ev.scenarioId ?? ''}
            onChange={(v) => set({ scenarioId: v || null })}
            options={[
              { value: '', label: '—' },
              ...scenarios.value.map((s) => ({ value: s.id, label: s.nameKo })),
            ]}
          />
        </label>
        {ev.choices.map((c, i) => (
          <div key={i} class="training-form__row">
            <span>{m.helper.choice(i)}</span>
            <div class="training-form__pair">
              <Input
                value={c.label}
                maxLength={MY_EVENT_LIMITS.label}
                onChange={(v) => setChoice(i, { label: v })}
                aria-label={`${m.helper.choice(i)} ${m.myEvents.choiceLabel}`}
              />
              <Input
                value={c.result ?? ''}
                maxLength={MY_EVENT_LIMITS.result}
                onChange={(v) => setChoice(i, { result: v || null })}
                aria-label={`${m.helper.choice(i)} ${m.myEvents.result}`}
                placeholder={m.myEvents.result}
              />
            </div>
          </div>
        ))}
        <Button
          size="sm"
          variant="ghost"
          icon="plus"
          disabled={ev.choices.length >= MY_EVENT_LIMITS.choices}
          onClick={() => set({ choices: [...ev.choices, { label: '', result: null }] })}
        >
          {m.myEvents.addChoice}
        </Button>
        {ev.choices.length > 0 && (
          <label class="training-form__row">
            <span>{m.myEvents.picked}</span>
            <Select
              value={ev.picked == null ? '' : String(ev.picked)}
              onChange={pick}
              options={[
                { value: '', label: '—' },
                ...ev.choices.map((c, i) => ({
                  value: String(i),
                  label: c.label || m.helper.choice(i),
                })),
              ]}
            />
          </label>
        )}
        {results.length > 0 && (
          <p class="uma-muted">
            {m.myEvents.readResults}: {results.join(' / ')}
          </p>
        )}
        <label class="training-form__row">
          <span>{m.myEvents.memo}</span>
          <Input
            value={ev.memo}
            maxLength={MY_EVENT_LIMITS.memo}
            onChange={(v) => set({ memo: v })}
          />
        </label>
      </div>
    </Dialog>
  );
}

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
  useEffect(() => loadTitleLookup(), []);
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
