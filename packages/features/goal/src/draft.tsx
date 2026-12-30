import { useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import type { Goal, GoalPace, GoalTarget } from '@uma/schema/goal';
import { GoalTarget as GoalTargetSchema } from '@uma/schema/goal';
import type { RunnerFitTarget } from '@uma/domain/goal';
import { Field, Input, Select, toast } from '@uma/ui';
import { editGoal, saveNewGoal } from './actions.ts';
import { defaultGoalName, isAutoName } from './auto-name.ts';
import { guideRunnerIds } from './data.ts';
import type { BaseData } from './data.ts';
import { m } from './messages.ts';
import { defaultCompetition, targetRace } from './model.ts';

function initialTarget(kind: GoalTarget['kind'], base: BaseData, today: string): GoalTarget {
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

/** 목표를 만들거나 고치는 동안의 입력과 저장. 새 목표 단계 창과 고치기 폼이 함께 쓴다 */
export function useGoalDraft({
  open,
  goal,
  base,
  today,
  onClose,
}: {
  open: boolean;
  goal: Goal | null;
  base: BaseData;
  today: string;
  onClose: () => void;
}) {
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

  return {
    target,
    setTarget,
    patch,
    /** 대상 종류를 바꾼다. 같은 종류면 넣어 둔 값을 그대로 둔다 */
    setKind: (k: GoalTarget['kind']) =>
      k !== target.kind && setTarget(initialTarget(k, base, today)),
    pace,
    setPace,
    name,
    setName,
    autoName,
    valuator,
    setValuator,
    runner,
    setRunner,
    fit,
    bannedText,
    setBannedText,
    saving,
    save,
  };
}

export type GoalDraft = ReturnType<typeof useGoalDraft>;

export function NameField({ draft }: { draft: GoalDraft }) {
  return (
    <Field label={m.editor.name}>
      {(id) => (
        <Input
          id={id}
          value={draft.name}
          placeholder={draft.autoName}
          maxLength={40}
          onChange={draft.setName}
        />
      )}
    </Field>
  );
}

export function ValuatorField({ draft }: { draft: GoalDraft }) {
  return (
    <Field label={m.editor.valuator} help={m.editor.valuatorHelp}>
      {(id) => (
        <Select<Goal['valuator']>
          id={id}
          value={draft.valuator}
          onChange={draft.setValuator}
          options={(['auto', 'heuristic'] as const).map((v) => ({
            value: v,
            label: m.editor.valuators[v],
          }))}
        />
      )}
    </Field>
  );
}
