import { useEffect, useMemo, useState } from 'preact/hooks';
import { APTITUDE_KEYS, type AptitudeKey } from '@uma/domain/grades';
import { cardAliases } from '@uma/feature-collection/selectors';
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
import { store } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { apt, m } from './messages.ts';
import type { SavedRental } from './store.ts';

const empty = (): RentalRecord => ({
  position: 2,
  confirmed: false,
  cards: ['', '', '', '', '', '', ''],
  factors: Array.from({ length: 7 }, () => ({ type: 'middle' as AptitudeKey, stars: 3 })),
  skills: [[], [], [], [], [], [], []],
});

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
  useEffect(() => {
    const cur = ctx.state.rentals.find((r) => r.id === id);
    setRec(cur ? structuredClone(cur.record) : empty());
    setName(cur?.name ?? '');
  }, [id, open]);
  const options = useMemo<PickerOption[]>(
    () =>
      ctx.cards.map((c) => ({
        value: c.id,
        label: c.display.label,
        keywords: [c.nameJa, c.id, ...cardAliases(c.id)],
      })),
    [ctx.cards],
  );
  const setRow = (
    k: number,
    patch: Partial<{ card: string; type: AptitudeKey; stars: number; skills: string }>,
  ) =>
    setRec((r) => ({
      ...r,
      cards: r.cards.map((c, j) => (j === k && patch.card !== undefined ? patch.card : c)),
      factors: r.factors.map((f, j) =>
        j === k ? { type: patch.type ?? f.type, stars: patch.stars ?? f.stars } : f,
      ),
      skills: r.skills.map((s, j) =>
        j === k && patch.skills !== undefined
          ? patch.skills
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean)
              .slice(0, 20)
          : s,
      ),
    }));
  const save = () => {
    try {
      normalizeRental(rec, ctx.card);
    } catch (e) {
      toast.error(m.failure(asFailure(e)));
      return;
    }
    const entry: SavedRental = {
      id: id || `rental-${Date.now().toString(36)}`,
      name: name.trim() || `${m.rental.title} ${ctx.state.rentals.length + 1}`,
      record: {
        ...rec,
        cards: [...rec.cards],
        factors: [...rec.factors],
        skills: rec.skills.map((s) => [...s]),
      },
    };
    void store((s) => ({ rentals: [...s.rentals.filter((r) => r.id !== entry.id), entry] }));
    setId(entry.id);
    toast.success(m.rental.saved);
  };
  const remove = () => {
    void store((s) => ({
      rentals: s.rentals.filter((r) => r.id !== id),
      settings: s.settings.rentalId === id ? { ...s.settings, rentalId: null } : s.settings,
    }));
    setId('');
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
            <Button variant="ghost" icon="trash" onClick={remove}>
              {m.actions.remove}
            </Button>
          )}
          <Button variant="primary" onClick={save}>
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
        <div class="pln-rental">
          {m.rental.rows.map((label, k) => (
            <>
              <span key={`l${k}`}>{label}</span>
              <Picker
                key={`p${k}`}
                options={options}
                value={rec.cards[k] || null}
                onChange={(v) => setRow(k, { card: v })}
                label={label}
                mode="popover"
              />
              <Select
                key={`t${k}`}
                label={m.node.factor}
                value={rec.factors[k]!.type}
                onChange={(v) => setRow(k, { type: v as AptitudeKey })}
                options={APTITUDE_KEYS.map((t) => ({ value: t, label: apt(t) }))}
              />
              <Select
                key={`s${k}`}
                label={m.node.stars}
                value={String(rec.factors[k]!.stars)}
                onChange={(v) => setRow(k, { stars: Number(v) })}
                options={['1', '2', '3'].map((v) => ({ value: v, label: `${v}★` }))}
              />
              <Input
                key={`k${k}`}
                aria-label={m.rental.skills}
                placeholder={m.rental.skills}
                value={rec.skills[k]!.join(', ')}
                onChange={(v) => setRow(k, { skills: v })}
              />
            </>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
