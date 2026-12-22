import { useEffect, useMemo, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { simulateStamina } from '@uma/domain/goal';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import type { Course } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { Button, EmptyState, HelpIcon, PageHeader, Skeleton, toast } from '@uma/ui';
import { loadBase, loadCourse, type StaminaBase } from './data.ts';
import { BuildPanel, CoursePanel, EffectsPanel, RandomPanel } from './InputPanels.tsx';
import { m } from './messages.ts';
import { formFromGoal, toStaminaInput } from './model.ts';
import { ResultPanel } from './ResultPanel.tsx';
import { pendingGoalFill } from './state.ts';
import { DEFAULT_FORM, staminaStore, type StaminaForm } from './store.ts';
import './stamina.css';

const form$ = persisted(staminaStore);

export default function StaminaPage() {
  const [base, setBase] = useState<StaminaBase | null>(null);
  const [error, setError] = useState(false);
  const [course, setCourse] = useState<Course | null>(null);
  const form = form$.value.value;
  const profile = activeGoalProfile.value;

  // 다시 시도는 기본 데이터와 코스를 모두 다시 읽는다(attempt가 코스 읽기를 다시 돌린다)
  const [attempt, setAttempt] = useState(0);
  const load = () => {
    setError(false);
    setAttempt((n) => n + 1);
    loadBase().then(setBase, () => setError(true));
  };
  useEffect(load, []);

  /** 저장하고 성공 여부를 돌려준다(실패는 여기서 알린다) */
  const save = (fn: (f: StaminaForm) => StaminaForm): Promise<boolean> =>
    form$.update(fn).then(
      () => true,
      () => {
        toast.error(m.saveFailed);
        return false;
      },
    );

  // 저장된 코스가 데이터에서 사라졌으면 기본 코스로 돌리고 알린다(열 때마다 오류가 나지 않게)
  const known = base?.courses.items.some((c) => c.courseKey === form.courseKey) ?? true;
  useEffect(() => {
    if (known || !base || !form$.loaded.value) return;
    const fallback =
      base.courses.items.find((c) => c.courseKey === DEFAULT_FORM.courseKey) ??
      base.courses.items[0];
    if (!fallback) return;
    void save((f) => ({ ...f, courseKey: fallback.courseKey, competitionId: null })).then(
      (ok) => ok && toast.show(m.courseMissing, { tone: 'warning' }),
    );
  }, [known, base]);

  useEffect(() => {
    if (!known) return;
    let live = true;
    loadCourse(form.courseKey).then(
      (c) => live && setCourse(c),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, [form.courseKey, attempt, known]);

  const fillFromGoal = async (p: GoalProfile) => {
    let courseFilled = true;
    const ok = await save((f) => {
      const r = formFromGoal(f, p);
      courseFilled = r.courseFilled;
      return r.form;
    });
    if (!ok) return;
    if (courseFilled) toast.success(m.filled);
    else toast.show(m.filledNoCourse, { tone: 'warning' });
  };

  // 목표에서 열렸으면(intent) 목표 값을 한 번 채운다
  useSignalEffect(() => {
    const p = activeGoalProfile.value;
    if (!pendingGoalFill.value || !p || !form$.loaded.value) return;
    pendingGoalFill.value = false;
    void fillFromGoal(p);
  });

  const result = useMemo(
    () =>
      course && course.courseKey === form.courseKey
        ? simulateStamina(toStaminaInput(form, course))
        : null,
    [form, course],
  );

  if (error)
    return (
      <>
        <PageHeader title={m.title} />
        <EmptyState title={m.loadFailed} action={<Button onClick={load}>{m.retry}</Button>} />
      </>
    );

  return (
    <>
      <PageHeader
        title={m.title}
        extra={<HelpIcon label={m.title}>{m.help}</HelpIcon>}
        actions={
          <>
            {profile && (
              <Button
                icon="target"
                onClick={() => void fillFromGoal(profile)}
                title={m.fromGoalHelp}
              >
                {m.fromGoal}
              </Button>
            )}
            <Button variant="ghost" onClick={() => void save(() => structuredClone(DEFAULT_FORM))}>
              {m.reset}
            </Button>
          </>
        }
      />
      <div class="stamina-layout">
        <div class="stamina-stack">
          {base ? <CoursePanel base={base} form={form} save={save} /> : <Skeleton />}
          <BuildPanel form={form} save={save} />
          <EffectsPanel form={form} save={save} />
          <RandomPanel form={form} save={save} result={result} />
        </div>
        <div class="stamina-result">
          {result ? <ResultPanel form={form} result={result} save={save} /> : <Skeleton />}
        </div>
      </div>
    </>
  );
}
