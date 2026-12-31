/** 스탯 5개와 현재 목표에 쓰는 적성 3칸 */
import type { ComponentChildren } from 'preact';
import { APTITUDE_KEYS, GRADE_LABELS, type AptitudeKey } from '@uma/domain/grades';
import { targetAptitudeKeys } from '@uma/domain/goal';
import { RUNNER_STATS } from '@uma/domain/runner-analysis';
import type { GoalProfile } from '@uma/schema/goal';
import { Field, HelpIcon, NumberField, Select } from '@uma/ui';
import { m } from '../messages.ts';
import { aptKey, setAptitude, setStat, statKey } from '../model.ts';
import { MAX_STAT, type Runner } from '../store.ts';
import { ConfirmButton } from './ConfirmButton.tsx';
import { Group } from './Group.tsx';

type Edit = (fn: (r: Runner) => Runner) => void;

/** S가 먼저 오는 등급 목록. 빈 값은 미입력 */
const GRADES = [
  { value: '', label: m.editor.empty },
  ...[8, 7, 6, 5, 4, 3, 2, 1].map((g) => ({ value: String(g), label: GRADE_LABELS[g]! })),
];

function Cell({ children, pending }: { children: ComponentChildren; pending: ComponentChildren }) {
  return (
    <div class="runners-section">
      {children}
      {pending}
    </div>
  );
}

export function StatsField({ runner, edit }: { runner: Runner; edit: Edit }) {
  return (
    <Group id="stats" title={m.editor.stats}>
      <div class="runners-grid">
        {RUNNER_STATS.map((k) => (
          <Cell
            key={k}
            pending={
              <ConfirmButton runner={runner} edit={edit} field={statKey(k)} name={m.stats[k]} />
            }
          >
            <NumberField
              label={m.stats[k]}
              allowEmpty
              min={1}
              max={MAX_STAT}
              value={runner.stats[k]}
              onChange={(v) => edit((r) => setStat(r, k, v))}
            />
          </Cell>
        ))}
      </div>
    </Group>
  );
}

export function AptitudesField({
  runner,
  edit,
  profile,
}: {
  runner: Runner;
  edit: Edit;
  profile: GoalProfile;
}) {
  const keys = targetAptitudeKeys({ ...profile.race, pace: profile.goal.pace });
  const target: AptitudeKey[] = [keys.ground, keys.distance, keys.style];
  // 사진에서 읽은 다른 적성도 확인할 때까지는 보인다
  const pending = APTITUDE_KEYS.filter(
    (k) => !target.includes(k) && runner.review.includes(aptKey(k)),
  );
  const list = [...target, ...pending];
  return (
    <Group
      id="aptitudes"
      title={m.editor.aptitudes}
      extra={<HelpIcon label={m.editor.aptitudes}>{m.editor.aptitudeHelp}</HelpIcon>}
    >
      <div class="runners-grid">
        {list.map((k) => (
          <Cell
            key={k}
            pending={
              <ConfirmButton runner={runner} edit={edit} field={aptKey(k)} name={m.aptitudes[k]} />
            }
          >
            <Field label={m.aptitudes[k]}>
              {(id) => (
                <Select
                  id={id}
                  value={String(runner.aptitudes[k] ?? '')}
                  options={GRADES}
                  onChange={(v) => edit((r) => setAptitude(r, k, v ? Number(v) : null))}
                />
              )}
            </Field>
          </Cell>
        ))}
      </div>
    </Group>
  );
}
