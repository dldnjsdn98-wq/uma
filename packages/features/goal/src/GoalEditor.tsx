import { useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { Goal, GoalPace, GoalTarget } from '@uma/schema/goal';
import { GoalTarget as GoalTargetSchema } from '@uma/schema/goal';
import { Button, Collapsible, Dialog, Field, Input, Segmented, Select, toast } from '@uma/ui';
import { editGoal, saveNewGoal } from './actions.ts';
import { defaultGoalName, isAutoName } from './auto-name.ts';
import { RunnerPicker } from './RunnerPicker.tsx';
import { CompetitionFields, CustomFields, RaceFields } from './TargetFields.tsx';
import type { RunnerFitTarget } from '@uma/domain/goal';
import { guideRunnerIds } from './data.ts';
import type { BaseData } from './data.ts';
import { m } from './messages.ts';
import { defaultCompetition, targetRace } from './model.ts';

type Kind = GoalTarget['kind'];
const PACES = ['escape', '1', '2', '3', '4'] as const;

export interface GoalEditorProps {
  open: boolean;
  /** 고칠 목표. null이면 새 목표 */
  goal: Goal | null;
  base: BaseData;
  today: string;
  onClose: () => void;
}

function initialTarget(kind: Kind, base: BaseData, today: string): GoalTarget {
  if (kind === 'competition')
    return {
      kind,
      competitionId:
        defaultCompetition(base.competitions, today)?.id ?? base.competitions[0]?.id ?? '',
    };
  const first = base.courses.items.find((c) => c.trackId === '10009') ?? base.courses.items[0];
  if (kind === 'race')
    return { kind, courseKey: first?.courseKey ?? '10906', season: 0, weather: 0, condition: 0 };
  return {
    kind,
    ground: 1,
    distance: 2000,
    trackId: 0,
    turn: 0,
    season: 0,
    weather: 0,
    condition: 0,
    banned: [],
  };
}

/** 보유 주자 추천에 쓰는 목표 적성 칸(마장·거리·각질)과 공략 주자 */
function useRunnerFit(target: GoalTarget, pace: GoalPace, base: BaseData): RunnerFitTarget | null {
  const [guideRunners, setGuideRunners] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void guideRunnerIds({ target, pace }).then((ids) => alive && setGuideRunners(ids));
    return () => {
      alive = false;
    };
  }, [target, pace]);
  return useMemo<RunnerFitTarget | null>(() => {
    const race = targetRace(target, base);
    return race ? { ...race, pace, guideRunnerIds: guideRunners } : null;
  }, [target, pace, base, guideRunners]);
}

/** 금지 스킬 입력칸 ↔ 목표 값(줄마다 이름 하나) */
const bannedTextOf = (goal: Goal | null) =>
  goal?.target.kind === 'custom' ? goal.target.banned.join('\n') : '';
const parseBanned = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

/** 이름 칸의 첫 값: 직접 지은 이름만 채운다. 비워 두면 대상·각질을 따르는 자동 이름이 흐리게 보이고 저장된다 */
const typedNameOf = (goal: Goal | null, base: BaseData) =>
  goal && !isAutoName(base, goal.name) ? goal.name : '';

/** 목표 만들기·고치기(선택기 대화상자) */
export function GoalEditor({ open, goal, base, today, onClose }: GoalEditorProps) {
  const [target, setTarget] = useState<GoalTarget>(
    () => goal?.target ?? initialTarget('competition', base, today),
  );
  const [pace, setPace] = useState<GoalPace>(goal?.pace ?? '2');
  const [name, setName] = useState(() => typedNameOf(goal, base));
  const [valuator, setValuator] = useState<Goal['valuator']>(goal?.valuator ?? 'auto');
  const [runner, setRunner] = useState<string | null>(goal?.runnerCardId ?? null);
  const [bannedText, setBannedText] = useState(() => bannedTextOf(goal));
  const [saving, setSaving] = useState(false);

  // 열 때(또는 고칠 목표가 바뀔 때)만 입력을 초기화한다. 그리기 전에 해야 사용자가 먼저 고른 값을
  // 늦게 도는 초기화가 덮지 않는다. 열려 있는 동안 같은 목표 객체가 새로 만들어져도 입력은 그대로 둔다.
  const openKey = open ? (goal?.id ?? '') : null;
  useLayoutEffect(() => {
    if (openKey === null) return;
    setTarget(goal?.target ?? initialTarget('competition', base, today));
    setPace(goal?.pace ?? '2');
    setName(typedNameOf(goal, base));
    setValuator(goal?.valuator ?? 'auto');
    setRunner(goal?.runnerCardId ?? null);
    setBannedText(bannedTextOf(goal));
  }, [openKey]);

  const autoName = defaultGoalName(base, target, pace);
  const fit = useRunnerFit(target, pace, base);
  const patch = (p: Partial<GoalTarget>) => setTarget((t) => ({ ...t, ...p }) as GoalTarget);

  const save = async () => {
    const t: GoalTarget =
      target.kind === 'custom' ? { ...target, banned: parseBanned(bannedText) } : target;
    const parsed = GoalTargetSchema.safeParse(t);
    if (!parsed.success) return toast.error(m.saveFailed);
    const finalName = (name.trim() || autoName).slice(0, 40);
    setSaving(true);
    try {
      if (goal) {
        const changed =
          JSON.stringify(goal.target) !== JSON.stringify(parsed.data) || goal.pace !== pace;
        await editGoal(goal.id, (g) => ({
          ...g,
          name: finalName,
          target: parsed.data,
          pace,
          valuator,
          runnerCardId: runner,
          // 대상·각질이 바뀌면 균형 규칙은 새 프리셋으로
          balance: changed ? null : g.balance,
        }));
      } else {
        await saveNewGoal({
          name: finalName,
          target: parsed.data,
          pace,
          valuator,
          runnerCardId: runner,
        });
      }
      toast.success(m.saved);
      onClose();
    } catch {
      toast.error(m.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={goal ? m.editor.titleEdit : m.editor.titleNew}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {m.editor.cancel}
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>
            {m.editor.save}
          </Button>
        </>
      }
    >
      <div class="goal-stack">
        <Segmented<Kind>
          label={m.editor.kind}
          value={target.kind}
          onChange={(k) => k !== target.kind && setTarget(initialTarget(k, base, today))}
          items={(['competition', 'race', 'custom'] as const).map((k) => ({
            value: k,
            label: m.editor.kinds[k],
          }))}
        />
        {target.kind === 'competition' && (
          <CompetitionFields target={target} patch={patch} base={base} />
        )}
        {target.kind === 'race' && <RaceFields target={target} patch={patch} base={base} />}
        {target.kind === 'custom' && (
          <CustomFields
            target={target}
            patch={patch}
            base={base}
            bannedText={bannedText}
            onBannedText={setBannedText}
          />
        )}
        <Segmented<GoalPace>
          label={m.editor.pace}
          value={pace}
          onChange={setPace}
          items={PACES.map((v) => ({ value: v, label: m.paces[v] }))}
        />
        <RunnerPicker value={runner} onChange={setRunner} fit={fit} />
        <Field label={m.editor.name}>
          {(id) => (
            <Input id={id} value={name} placeholder={autoName} maxLength={40} onChange={setName} />
          )}
        </Field>
        <Collapsible title={m.editor.valuator}>
          <Field label={m.editor.valuator} help={m.editor.valuatorHelp}>
            {(id) => (
              <Select<Goal['valuator']>
                id={id}
                value={valuator}
                onChange={setValuator}
                options={(['auto', 'heuristic'] as const).map((v) => ({
                  value: v,
                  label: m.editor.valuators[v],
                }))}
              />
            )}
          </Field>
        </Collapsible>
      </div>
    </Dialog>
  );
}
