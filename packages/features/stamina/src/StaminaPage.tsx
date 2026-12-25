import { useEffect, useMemo, useState } from 'preact/hooks';
import { persisted } from '@uma/runtime';
import { simulateStamina } from '@uma/domain/goal';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import type { Course } from '@uma/schema/data';
import { Button, Collapsible, EmptyState, HelpIcon, PageHeader, Skeleton, toast } from '@uma/ui';
import { loadBase, loadCourse, type StaminaBase } from './data.ts';
import { AdjustPanel, BuildPanel, CoursePanel, EffectsPanel, RandomPanel } from './InputPanels.tsx';
import { m } from './messages.ts';
import { detailChanges, toStaminaInput } from './model.ts';
import { ResultPanel, VerdictBar } from './ResultPanel.tsx';
import { DEFAULT_FORM, staminaStore, type StaminaForm } from './store.ts';
import { useGoalFill } from './useGoalFill.ts';
import './stamina.css';

const form$ = persisted(staminaStore);

export default function StaminaPage() {
  const [base, setBase] = useState<StaminaBase | null>(null);
  const [baseError, setBaseError] = useState(false);
  const [courseError, setCourseError] = useState(false);
  const [course, setCourse] = useState<Course | null>(null);
  const form = form$.value.value;
  const profile = activeGoalProfile.value;

  // 다시 시도는 기본 데이터와 코스를 모두 다시 읽는다(attempt가 코스 읽기를 다시 돌린다)
  const [attempt, setAttempt] = useState(0);
  const load = () => {
    setBaseError(false);
    setAttempt((n) => n + 1);
    loadBase().then(setBase, () => setBaseError(true));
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
  }, [known, base, form$.loaded.value]);

  useEffect(() => {
    if (!known) return;
    let live = true;
    // 앞의 코스(사라진 코스 등)를 못 읽은 오류를 남기지 않는다
    setCourseError(false);
    loadCourse(form.courseKey).then(
      (c) => live && setCourse(c),
      () => live && setCourseError(true),
    );
    return () => {
      live = false;
    };
  }, [form.courseKey, attempt, known]);

  const fillFromGoal = useGoalFill(form$.loaded, () => form$.value.peek(), save);

  const result = useMemo(
    () =>
      course && course.courseKey === form.courseKey
        ? simulateStamina(toStaminaInput(form, course))
        : null,
    [form, course],
  );

  const changes = detailChanges(form);

  if (baseError || courseError)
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
        // 버튼 설명도 여기에 둔다: 폰 폭에서는 버튼 옆에 아이콘을 더 둘 자리가 없다
        extra={
          <HelpIcon label={m.title} placement="bottom">
            {profile ? `${m.help}. ${m.fromGoalHelp}` : m.help}
          </HelpIcon>
        }
        actions={
          <>
            {profile && (
              <Button icon="target" onClick={() => void fillFromGoal(profile)}>
                {m.fromGoal}
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() =>
                void save((f) => ({ ...structuredClone(DEFAULT_FORM), filledFrom: f.filledFrom }))
              }
            >
              {m.reset}
            </Button>
          </>
        }
      />
      <div class="stamina-stack">
        {result ? <ResultPanel form={form} result={result} /> : <Skeleton lines={4} />}
        <div class="stamina-columns">
          <BuildPanel form={form} save={save} />
          {base ? <CoursePanel base={base} form={form} save={save} /> : <Skeleton />}
        </div>
        <div>
          <Collapsible title={m.detail.title}>
            {result && <VerdictBar result={result} />}
            <div class="stamina-columns stamina-details">
              <EffectsPanel form={form} save={save} />
              <div class="stamina-stack">
                <AdjustPanel form={form} save={save} />
                <RandomPanel form={form} save={save} result={result} />
              </div>
            </div>
          </Collapsible>
          {changes.length > 0 && (
            <span class="uma-muted" data-testid="stamina-detail-changes">
              {changes.join(', ')}
            </span>
          )}
        </div>
      </div>
    </>
  );
}
