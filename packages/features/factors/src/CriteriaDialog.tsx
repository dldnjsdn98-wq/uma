import { useState } from 'preact/hooks';
import { persisted } from '@uma/runtime';
import { FACTOR_LIMITS, type FactorCriteria } from '@uma/schema/factors';
import { splitStars } from '@uma/domain/factors';
import { Button, Dialog, Field, Input } from '@uma/ui';
import { m } from './messages.ts';
import { catalog } from './state.ts';
import { prefsStore } from './store.ts';

const prefs = persisted(prefsStore);
const clampInt = (s: string) => Math.min(999, Math.max(0, Math.floor(Number(s) || 0)));

/** 필수 인자 줄 해석: 모든 줄에 1~3 별이 있어야 한다 */
function parseRequired(text: string): FactorCriteria['required'] | null {
  const out: FactorCriteria['required'] = [];
  for (const line of text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const { name, stars } = splitStars(line, (n) => !!catalog.value?.get(n));
    if (!name || stars == null) return null;
    out.push({ name: name.slice(0, FACTOR_LIMITS.name), stars });
  }
  return out.length <= FACTOR_LIMITS.required ? out : null;
}

/** 판정 기준(FAC-08). 대회·각질은 목표에서 온다 */
export const CriteriaDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) =>
  open ? <CriteriaForm onClose={onClose} /> : null;

/** 열 때마다 새로 만든다. 연 뒤에 effect로 채우면 그 사이에 넣은 값이 지워진다(D156) */
function CriteriaForm({ onClose }: { onClose: () => void }) {
  const c = prefs.value.value.criteria;
  const [minSkills, setMinSkills] = useState(String(c.minSkills));
  const [minHidden, setMinHidden] = useState(String(c.minHidden));
  const [required, setRequired] = useState(() =>
    c.required.map((r) => `${r.name} ${r.stars}`).join('\n'),
  );
  const [error, setError] = useState<string | undefined>();

  const save = async () => {
    const req = parseRequired(required);
    if (!req) return setError(m.criteriaDialog.requiredError);
    await prefs.update((v) => ({
      ...v,
      criteria: { minSkills: clampInt(minSkills), minHidden: clampInt(minHidden), required: req },
    }));
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={m.criteriaDialog.title}
      footer={
        <Button variant="primary" onClick={save}>
          {m.criteriaDialog.save}
        </Button>
      }
    >
      <div class="factors-stack">
        <div class="factors-row">
          <Field label={m.criteriaDialog.minSkills}>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={0}
                max={999}
                value={minSkills}
                onChange={setMinSkills}
              />
            )}
          </Field>
          <Field label={m.criteriaDialog.minHidden}>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={0}
                max={999}
                value={minHidden}
                onChange={setMinHidden}
              />
            )}
          </Field>
        </div>
        <Field label={m.criteriaDialog.required} help={m.criteriaDialog.requiredHelp} error={error}>
          {(id) => (
            <textarea
              id={id}
              class="uma-input factors-textarea"
              rows={5}
              value={required}
              placeholder="가을 우마무스메○ 2"
              onInput={(e) => setRequired((e.target as HTMLTextAreaElement).value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
