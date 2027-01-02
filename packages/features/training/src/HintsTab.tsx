import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { budgetPlan } from '@uma/feature-skill-budget/selectors';
import { hintRows, latestTurn, learnedSkills, type HintRow } from '@uma/domain/training';
import type { GoalProfile } from '@uma/schema/goal';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  EmptyState,
  HelpIcon,
  IconButton,
  Panel,
  Table,
  toast,
  type Column,
} from '@uma/ui';
import { useRef, useState } from 'preact/hooks';
import { skills, tiers } from './data.ts';
import { m } from './messages.ts';
import { fmtNum, gradeOf, isImportant } from './model.ts';
import { SkillPickDialog, Unresolved } from './Review.tsx';
import { activeId, canSendBudget, ptSpent, sendToBudget, setHint, state } from './state.ts';

const hintColumns = (
  profile: GoalProfile | null,
  edit: (skillId: string, hintLv: number) => void,
): Column<HintRow>[] => [
  {
    key: 'name',
    header: m.hints.skill,
    sortValue: (r) => r.name,
    cell: (r) => (
      <span class="training-cell">
        {r.name}
        {r.uncertain && (
          <Badge tone="warn" icon="warning">
            {m.hints.check}
          </Badge>
        )}
        {/* 맞으면 여기서 끝낸다. 틀렸으면 Lv을 0으로 내린다(D198) */}
        {r.uncertain && (
          <Button
            size="sm"
            variant="secondary"
            aria-label={m.hints.confirmLabel(r.name)}
            onClick={() => edit(r.skillId, r.hintLv)}
          >
            {m.hints.confirm}
          </Button>
        )}
        {r.acquired && (
          <Badge tone="ok" icon="check">
            {m.deckSkills.acquired}
          </Badge>
        )}
        {r.manual && <Badge tone="neutral">{m.hints.manual}</Badge>}
      </span>
    ),
  },
  {
    key: 'lv',
    header: m.hints.lv,
    numeric: true,
    sortValue: (r) => r.hintLv,
    cell: (r) => (
      <span class="training-stepper">
        <IconButton
          icon="minus"
          size="sm"
          label={`${r.name} -1`}
          onClick={() => edit(r.skillId, r.hintLv - 1)}
        />
        <strong>{r.hintLv}</strong>
        <IconButton
          icon="plus"
          size="sm"
          label={`${r.name} +1`}
          disabled={r.hintLv >= 5}
          onClick={() => edit(r.skillId, r.hintLv + 1)}
        />
      </span>
    ),
  },
  {
    key: 'cost',
    header: (
      <span class="training-cell">
        {m.hints.cost}
        <HelpIcon label={m.hints.cost}>{m.hints.costHelp}</HelpIcon>
      </span>
    ),
    numeric: true,
    sortValue: (r) => r.cost ?? 0,
    cell: (r) => fmtNum(r.cost),
  },
  {
    key: 'grade',
    // 폰에서는 이름 아래에. 등급이 없으면 비운다(D184)
    phone: { under: 'name' },
    header: m.hints.grade,
    sortValue: (r) =>
      ['required', 'core', 'nice', 'none'].indexOf(gradeOf(profile, r.skillId) ?? 'none'),
    cell: (r) => {
      const g = gradeOf(profile, r.skillId);
      return g && g !== 'none' ? (
        <span class="training-grade">
          <Badge tone={isImportant(g) ? 'accent' : 'neutral'}>{m.grades[g]}</Badge>
        </span>
      ) : (
        <span class="training-grade--none">—</span>
      );
    },
  },
];

/**
 * 고치기 시작하면 그때의 순서를 화면을 떠날 때까지 둔다: Lv 순이라 누를 때마다 줄이 옮겨 가 다른 힌트를 누르기 쉬웠다.
 * 그 뒤에 새로 받은 힌트는 맨 아래에 온다. 다른 기록을 열면 다시 정렬한다
 */
function useSteady(rows: readonly HintRow[], session: string | null) {
  const kept = useRef<{ session: string | null; ids: string[] } | null>(null);
  if (kept.current && kept.current.session !== session) kept.current = null;
  const ids = kept.current?.ids;
  const at = (r: HintRow) => {
    const i = ids!.indexOf(r.skillId);
    return i < 0 ? ids!.length : i;
  };
  const list = ids ? [...rows].sort((a, b) => at(a) - at(b)) : rows;
  return {
    list,
    freeze: () => {
      kept.current ??= { session, ids: rows.map((r) => r.skillId) };
    },
  };
}

/** 힌트 탭: 받은 힌트 표(±로 고치기), 구입장으로 보내기·추천, 확인 필요한 힌트 */
export function HintsTab() {
  const profile = activeGoalProfile.value;
  const rows = hintRows(state.value, skills.value, { tiers: tiers.value }).sort((a, b) => {
    const ga = isImportant(gradeOf(profile, a.skillId));
    const gb = isImportant(gradeOf(profile, b.skillId));
    // 배운 스킬은 아래로
    return (
      Number(a.acquired) - Number(b.acquired) || Number(gb) - Number(ga) || b.hintLv - a.hintLv
    );
  });
  const { list, freeze } = useSteady(rows, activeId.value);
  const [adding, setAdding] = useState(false);
  return (
    <div class="training-stack">
      <div class="training-bar">
        <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
          {m.hints.add}
        </Button>
        <span class="training-spacer" />
        {/* 힌트가 없어도 Pt를 보내거나 구입장을 이 육성의 것으로 바꿀 수 있다 */}
        {canSendBudget() && activeId.value && <SendToBudget />}
      </div>
      {canSendBudget() && <BudgetPlanPanel />}
      <Table
        columns={hintColumns(profile, (id, lv) => {
          freeze();
          setHint(id, lv);
        })}
        rows={list}
        rowKey={(r) => r.skillId}
        caption={m.tabs.hints}
        empty={<EmptyState icon="star" title={m.hints.empty} />}
      />
      <Unresolved kind="hint" />
      <SkillPickDialog
        open={adding}
        onClose={() => setAdding(false)}
        onPick={(id) => {
          setHint(id, (state.value.hints[id]?.hintLv ?? 0) + 1);
          setAdding(false);
        }}
      />
    </div>
  );
}

/** 힌트를 스킬 구입장(T13)으로: 추천만 갱신하거나 구입장을 연다 */
function SendToBudget() {
  const plan = async () => {
    await sendToBudget(false);
    const got = budgetPlan.value;
    if (got && !got.error && !got.picks.length) toast.show(m.hints.planNone);
  };
  return (
    <>
      <Button size="sm" onClick={() => void plan().catch(() => toast.error(m.hints.planFailed))}>
        {m.hints.plan}
      </Button>
      <Button
        size="sm"
        variant="primary"
        onClick={() =>
          void sendToBudget(true).then(
            (n) => n && toast.success(m.hints.budgetDone(n)),
            () => toast.error(m.hints.budgetFailed),
          )
        }
      >
        {m.hints.budget}
      </Button>
    </>
  );
}

/** 구입장(T13) 추천: 힌트를 open:false로 보낸 뒤 budgetPlan selector로 읽는다. 다른 육성의 계획이면 보이지 않는다 */
function BudgetPlanPanel() {
  const plan = budgetPlan.value;
  if (!plan || plan.runId !== activeId.value || (!plan.picks.length && !plan.error)) return null;
  // 받은 뒤로 Pt가 바뀌었거나 스킬을 샀으면 추천과 남는 Pt는 앞의 것이다.
  // 직접 적은 Pt는 육성의 Pt와 견주지 않고, 추천한 것을 이미 배웠는지로 안다
  const learned = learnedSkills(state.value, tiers.value);
  const old =
    plan.picks.some((p) => learned.has(p.skillId)) ||
    (plan.points != null &&
      (ptSpent.value ||
        (plan.pointsState !== 'manual' && plan.points !== latestTurn(state.value)?.skillPt)));
  return (
    <Panel>
      <div class="training-bar">
        <strong>{m.hints.planTitle}</strong>
        {old && (
          <Badge tone="warn" icon="redo">
            {m.hints.planOld}
          </Badge>
        )}
        {!old && plan.remaining != null && (
          <span class="uma-muted">{m.hints.planPoints(plan.cost, plan.remaining)}</span>
        )}
        {!old && plan.balanceMet === false && (
          <Badge tone="warn" icon="warning">
            {m.hints.planBalance}
          </Badge>
        )}
        {!old && plan.error && (
          <Badge tone="warn" icon="warning">
            {plan.relaxed
              ? plan.error.code === 'required-over' && plan.error.unsure
                ? m.hints.planUnsure
                : m.hints.planRelaxed
              : plan.points == null
                ? m.hints.planNoPoints
                : m.hints.planError}
          </Badge>
        )}
      </div>
      {/* 이미 산 스킬이 살 것으로 남아 보이지 않게 한다 */}
      {!old && (
        <ChipGroup label={m.hints.planTitle}>
          {plan.picks.map((p) => (
            <Chip key={p.skillId} {...(p.why === 'required' ? { icon: 'star' as const } : {})}>
              {p.name} {fmtNum(p.cost)}
            </Chip>
          ))}
        </ChipGroup>
      )}
    </Panel>
  );
}
