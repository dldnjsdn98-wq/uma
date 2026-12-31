import { MY_EVENT_LIMITS, type MyEvent, type MyEventDraft } from '@uma/domain/training';
import { Button, Dialog, HelpIcon, Input, Select, toast } from '@uma/ui';
import { useState } from 'preact/hooks';
import { names, scenarios } from './data.ts';
import { m } from './messages.ts';
import { saveMyEvent, saveNewMyEvent, state } from './state.ts';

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

/** 저장 초안(지금 이벤트) → 새 기록. 선택지가 없으면 읽은 결과 문구를 메모에 넣는다 */
const fromDraft = (draft: MyEventDraft): MyEvent => ({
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

/**
 * 내 이벤트 기록 고치기·새로 저장(TRN-10). 새로 저장이면 draft(지금 이벤트의 제목·선택지·읽은 결과 문구)에서 시작한다.
 * 고른 선택지를 정하면 읽은 결과 문구를 그 선택지 결과 칸에 넣는다(비어 있을 때)
 */
export function MyEventDialog({ open, draft, edit, onClose }: MyEventDialogProps) {
  const start = edit ? structuredClone(edit) : draft ? fromDraft(draft) : null;
  if (!open || !start) return null;
  return <MyEventForm start={start} draft={draft} edit={edit} onClose={onClose} />;
}

interface MyEventDialogProps {
  open: boolean;
  draft?: MyEventDraft | null | undefined;
  edit?: MyEvent | null | undefined;
  onClose: () => void;
}

/** 열 때마다 새로 만든다. 연 뒤에 effect로 채우면 앞에 연 기록이 잠깐 보이고, 그 사이에 친 글자가 지워진다(D156) */
function MyEventForm({
  start,
  draft,
  edit,
  onClose,
}: Omit<MyEventDialogProps, 'open'> & { start: MyEvent }) {
  const [ev, setEv] = useState<MyEvent>(start);
  const results = draft?.results ?? [];
  const set = (p: Partial<MyEvent>) => setEv({ ...ev, ...p });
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
        <ChoiceFields ev={ev} results={results} onChange={set} />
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

/** 선택지마다 문구·결과, 선택지 추가, 고른 선택지 */
function ChoiceFields({
  ev,
  results,
  onChange,
}: {
  ev: MyEvent;
  /** 읽은 결과 문구(고른 선택지의 빈 결과 칸에 넣는다) */
  results: readonly string[];
  onChange: (p: Partial<MyEvent>) => void;
}) {
  const setChoice = (i: number, p: Partial<MyEvent['choices'][number]>) =>
    onChange({ choices: ev.choices.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const pick = (v: string) => {
    const picked = v === '' ? null : Number(v);
    const text = results.join(' / ');
    onChange({
      picked,
      choices: ev.choices.map((c, i) =>
        i === picked && text && !c.result ? { ...c, result: text } : c,
      ),
    });
  };
  return (
    <>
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
        onClick={() => onChange({ choices: [...ev.choices, { label: '', result: null }] })}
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
    </>
  );
}
