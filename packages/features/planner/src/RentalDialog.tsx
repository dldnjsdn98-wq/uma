import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { APTITUDE_KEYS, type AptitudeKey, type RedFactor } from '@uma/domain/grades';
import type { CardView } from '@uma/data';
import { asFailure, normalizeRental, type RentalRecord } from '@uma/domain/lineage';
import {
  Button,
  Checkbox,
  Dialog,
  Field,
  Input,
  Picker,
  Select,
  toast,
  type PickerOption,
} from '@uma/ui';
import { store, withinLimit } from './actions.ts';
import { cardOption, ChosenCard } from './card-options.tsx';
import type { PlannerCtx } from './context.ts';
import { apt, m } from './messages.ts';
import { RENTAL_MAX, type SavedRental } from './store.ts';

const empty = (): RentalRecord => ({
  position: 2,
  confirmed: false,
  cards: ['', '', '', '', '', '', ''],
  factors: Array.from({ length: 7 }, () => ({ type: 'middle' as AptitudeKey, stars: 3 })),
  skills: [[], [], [], [], [], [], []],
});

/** 개체 한 줄에서 고친 값 */
interface RowPatch {
  card?: string;
  type?: AptitudeKey;
  stars?: number;
}

const joinSkills = (skills: RentalRecord['skills']) => skills.map((s) => s.join(', '));
const parseSkills = (text: string) =>
  text
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20);

function patchRow(r: RentalRecord, k: number, patch: RowPatch): RentalRecord {
  const { card, type, stars } = patch;
  return {
    ...r,
    cards: r.cards.map((c, j) => (j === k && card !== undefined ? card : c)),
    factors: r.factors.map((f, j) =>
      j === k ? { type: type ?? f.type, stars: stars ?? f.stars } : f,
    ),
  };
}

/** 대여 이력 등록(PLN-03): 대여 본체 + 부모 2 + 조부모 4, 사용 위치, 7개체 확인 */
export function RentalDialog({
  ctx,
  open,
  onClose,
}: {
  ctx: PlannerCtx;
  open: boolean;
  onClose: () => void;
}) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [rec, setRec] = useState<RentalRecord>(empty);
  // 스킬 칸은 친 글자 그대로 두고 저장할 때 나눈다(치는 중에 나누면 끝의 쉼표가 지워진다)
  const [skillTexts, setSkillTexts] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  /** 폼을 불러온 횟수. 저장을 기다리는 동안 다른 이력을 고르거나 창을 다시 열었는지 안다 */
  const loads = useRef(0);
  /** 방금 저장해 id만 붙은 이력. 폼에 이미 내용이 있어 다시 불러오지 않는다 */
  const adopted = useRef('');
  useEffect(() => {
    const isAdopted = !!id && adopted.current === id;
    adopted.current = '';
    if (isAdopted) return;
    loads.current++;
    const cur = ctx.state.rentals.find((r) => r.id === id);
    const record = cur ? structuredClone(cur.record) : empty();
    setRec(record);
    setSkillTexts(joinSkills(record.skills));
    setName(cur?.name ?? '');
  }, [id, open]);
  const options = useMemo<PickerOption[]>(() => ctx.cards.map(cardOption), [ctx.cards]);
  const save = async () => {
    try {
      normalizeRental(rec, ctx.card);
    } catch (e) {
      toast.error(m.failure(asFailure(e)));
      return;
    }
    const skills = rec.skills.map((_, k) => parseSkills(skillTexts[k] ?? ''));
    const entry: SavedRental = {
      id: id || `rental-${Date.now().toString(36)}`,
      name: name.trim() || `${m.rental.title} ${ctx.state.rentals.length + 1}`,
      record: {
        ...rec,
        cards: [...rec.cards],
        factors: [...rec.factors],
        skills,
      },
    };
    // 저장된 뒤에만 그 이력으로 넘어간다(실패했는데 넘어가면 없는 이력을 불러와 입력이 지워진다)
    const form = loads.current;
    setSaving(true);
    const saved = await store((s) => ({
      rentals: withinLimit(
        [...s.rentals.filter((r) => r.id !== entry.id), entry],
        RENTAL_MAX,
        m.rental.full,
      ),
    }));
    setSaving(false);
    if (!saved) return;
    toast.success(m.rental.saved);
    if (loads.current !== form) return;
    if (!id) adopted.current = entry.id;
    setId(entry.id);
    // 저장된 값(붙은 이름, 빈 항목을 빼고 20개까지인 스킬)을 보인다. 그사이 고친 칸은 그대로 둔다
    const stored = joinSkills(skills);
    setName((n) => (n === name ? entry.name : n));
    setSkillTexts((texts) => texts.map((t, k) => (t === skillTexts[k] ? stored[k]! : t)));
  };
  const remove = async () => {
    const form = loads.current;
    const removed = await store((s) => ({
      rentals: s.rentals.filter((r) => r.id !== id),
      settings: s.settings.rentalId === id ? { ...s.settings, rentalId: null } : s.settings,
    }));
    if (removed && loads.current === form) setId('');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={m.rental.title}
      footer={
        <div class="pln-row">
          {id && (
            <Button variant="ghost" icon="trash" onClick={() => void remove()}>
              {m.actions.remove}
            </Button>
          )}
          <Button variant="primary" disabled={saving} onClick={() => void save()}>
            {m.actions.save}
          </Button>
        </div>
      }
    >
      <div class="pln-stack">
        <div class="pln-row">
          <Select
            label={m.rental.title}
            value={id}
            onChange={setId}
            options={[
              { value: '', label: m.rental.add },
              ...ctx.state.rentals.map((r) => ({ value: r.id, label: r.name })),
            ]}
          />
          <Field label={m.rental.name}>
            {(fid) => <Input id={fid} value={name} maxLength={80} onChange={setName} />}
          </Field>
          <Field label={m.rental.position}>
            {(fid) => (
              <Select
                id={fid}
                value={String(rec.position)}
                onChange={(v) => setRec((r) => ({ ...r, position: Number(v) }))}
                options={[1, 2, 3, 4, 5, 6].map((p) => ({
                  value: String(p),
                  label: m.rental.positions[p]!,
                }))}
              />
            )}
          </Field>
          <Checkbox
            checked={rec.confirmed}
            onChange={(v) => setRec((r) => ({ ...r, confirmed: v }))}
            label={m.rental.confirmed}
          />
        </div>
        <div class="pln-rental-box">
          <div class="pln-rental">
            {m.rental.rows.map((label, k) => (
              <RentalRow
                key={k}
                label={label}
                options={options}
                cardId={rec.cards[k]!}
                card={ctx.card(rec.cards[k]!)}
                factor={rec.factors[k]!}
                skills={skillTexts[k] ?? ''}
                onChange={(patch) => setRec((r) => patchRow(r, k, patch))}
                onSkills={(text) => setSkillTexts((t) => t.map((x, j) => (j === k ? text : x)))}
              />
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** 대여 본체·조상 한 명: 의상, 적인자, 확인한 스킬 */
function RentalRow({
  label,
  options,
  cardId,
  card,
  factor,
  skills,
  onChange,
  onSkills,
}: {
  label: string;
  options: PickerOption[];
  /** 고르지 않았으면 빈 글자 */
  cardId: string;
  card: CardView | undefined;
  factor: RedFactor;
  /** 쉼표로 이은 스킬 이름(친 글자 그대로) */
  skills: string;
  onChange: (patch: RowPatch) => void;
  onSkills: (text: string) => void;
}) {
  return (
    <div class="pln-rental__row" role="group" aria-label={label}>
      <span>{label}</span>
      <div class="pln-section">
        {cardId && <ChosenCard card={card} id={cardId} onRemove={() => onChange({ card: '' })} />}
        <Picker
          options={options}
          value={cardId || null}
          onChange={(v) => onChange({ card: v })}
          label={label}
          mode="popover"
        />
      </div>
      <Select
        label={m.node.factor}
        value={factor.type}
        onChange={(v) => onChange({ type: v as AptitudeKey })}
        options={APTITUDE_KEYS.map((t) => ({ value: t, label: apt(t) }))}
      />
      <Select
        label={m.node.stars}
        value={String(factor.stars)}
        onChange={(v) => onChange({ stars: Number(v) })}
        options={['1', '2', '3'].map((v) => ({ value: v, label: `${v}★` }))}
      />
      <Input
        aria-label={m.rental.skills}
        placeholder={m.rental.skills}
        value={skills}
        onChange={onSkills}
      />
    </div>
  );
}
