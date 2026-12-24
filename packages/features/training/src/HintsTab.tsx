import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { budgetPlan } from '@uma/feature-skill-budget/selectors';
import { hintRows, type HintRow } from '@uma/domain/training';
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
import { useState } from 'preact/hooks';
import { skills, tiers } from './data.ts';
import { m } from './messages.ts';
import { fmtNum, gradeOf, isImportant } from './model.ts';
import { SkillPickDialog, SpentAsks, Unresolved } from './Review.tsx';
import { canSendBudget, sendToBudget, setHint, state, undoLearned } from './state.ts';

/** 화면에서 읽은 획득은 되돌리지 않는다. 직접 골랐거나 쓴 Pt로 알아낸 것만(D188) */
const canUndo = (id: string) => {
  const a = state.value.acquired[id];
  return !!a?.acquired && (a.manual || !!a.inferred);
};

const hintColumns = (profile: GoalProfile | null): Column<HintRow>[] => [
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
        {r.acquired && (
          <Badge tone="ok" icon="check">
            {m.deckSkills.acquired}
          </Badge>
        )}
        {r.acquired && canUndo(r.skillId) && (
          <Button size="sm" variant="ghost" onClick={() => undoLearned(r.skillId)}>
            {m.hints.undo}
          </Button>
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
          onClick={() => setHint(r.skillId, r.hintLv - 1)}
        />
        <strong>{r.hintLv}</strong>
        <IconButton
          icon="plus"
          size="sm"
          label={`${r.name} +1`}
          disabled={r.hintLv >= 5}
          onClick={() => setHint(r.skillId, r.hintLv + 1)}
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
  const [adding, setAdding] = useState(false);
  return (
    <div class="training-stack">
      <div class="training-bar">
        <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
          {m.hints.add}
        </Button>
        <span class="training-spacer" />
        {canSendBudget() && rows.length > 0 && <SendToBudget />}
      </div>
      {canSendBudget() && <BudgetPlanPanel />}
      <Table
        columns={hintColumns(profile)}
        rows={rows}
        rowKey={(r) => r.skillId}
        caption={m.tabs.hints}
        empty={<EmptyState icon="star" title={m.hints.empty} />}
      />
      <SpentAsks />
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
  return (
    <>
      <Button
        size="sm"
        onClick={() => void sendToBudget(false).catch(() => toast.error(m.hints.planFailed))}
      >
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

/** 구입장(T13) 추천: 힌트를 open:false로 보낸 뒤 budgetPlan selector로 읽는다 */
function BudgetPlanPanel() {
  const plan = budgetPlan.value;
  if (!plan || (!plan.picks.length && !plan.error)) return null;
  return (
    <Panel>
      <div class="training-bar">
        <strong>{m.hints.planTitle}</strong>
        <span class="uma-muted">{m.hints.planPoints(plan.cost, plan.remaining)}</span>
        {!plan.balanceMet && (
          <Badge tone="warn" icon="warning">
            {m.hints.planBalance}
          </Badge>
        )}
        {plan.error && (
          <Badge tone="warn" icon="warning">
            {m.hints.planError}
          </Badge>
        )}
      </div>
      <ChipGroup label={m.hints.planTitle}>
        {plan.picks.map((p) => (
          <Chip key={p.skillId} {...(p.why === 'required' ? { icon: 'star' as const } : {})}>
            {p.name} {fmtNum(p.cost)}
          </Chip>
        ))}
      </ChipGroup>
    </Panel>
  );
}
