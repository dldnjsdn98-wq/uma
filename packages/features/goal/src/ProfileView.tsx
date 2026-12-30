import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import type { Goal, GoalProfile, SkillGrade } from '@uma/schema/goal';
import { raceContext } from '@uma/domain/race';
import { intents, todayKst } from '@uma/runtime';
import {
  Badge,
  ActionRow,
  Chip,
  ChipGroup,
  Collapsible,
  CourseRail,
  EmptyState,
  HelpIcon,
  LinkList,
  LinkRow,
  SearchInput,
  Stat,
  Switch,
  toast,
} from '@uma/ui';
import { editGoal, saveFailed } from './actions.ts';
import { GuidePick } from './GuidePick.tsx';
import { RailLegend } from './RailLegend.tsx';
import { BalanceEditor } from './BalanceEditor.tsx';
import type { BaseData } from './data.ts';
import { m } from './messages.ts';
import { raceEnded, setBalanceRule, setSkillMark, setSkillWeight } from './model.ts';
import { SkillTable } from './SkillTable.tsx';
import {
  courseRail,
  filterSkillRows,
  raceSummary,
  shownRanks,
  skillRows,
  topSkills,
  type SkillRow,
} from './view.ts';
import { WhyDrawer } from './WhyDrawer.tsx';

function Summary({ goal, profile, today }: { goal: Goal; profile: GoalProfile; today: string }) {
  const r = profile.race;
  return (
    <div class="goal-row" data-testid="goal-summary">
      <span class="uma-strong">{r.name}</span>
      <Badge>{m.paces[profile.goal.pace]}</Badge>
      <span class="uma-muted">{raceSummary(profile)}</span>
      {r.status === 'estimated' && (
        <Badge tone="warn" icon="warning">
          {m.summary.estimated}
        </Badge>
      )}
      {raceEnded(r, today) && <Badge>{m.summary.ended}</Badge>}
      {raceContext(r).rules.banDebuffs && (
        <Badge tone="danger" icon="error">
          {m.summary.debuffBan}
        </Badge>
      )}
      {r.banned.length > 0 && (
        <span class="goal-help">
          <Badge>{m.summary.banned(r.banned.length)}</Badge>
          <HelpIcon label={m.summary.bannedList} placement="bottom">
            {r.banned.join(', ')}
          </HelpIcon>
        </span>
      )}
      {profile.guide && profile.guide.skillCount > 0 && (
        <span class="goal-help" data-testid="goal-guide-badge">
          <Badge tone="accent" icon="map">
            {m.summary.guide}
          </Badge>
          <HelpIcon label={m.summary.guide} placement="bottom">
            {m.summary.guideHelp(
              profile.guide.skillCount,
              profile.guide.accelMin,
              profile.guide.referenceStamina,
            )}
          </HelpIcon>
        </span>
      )}
      {goal.target.kind === 'competition' && (
        <GuidePick
          key={goal.target.competitionId}
          goal={goal}
          used={profile.guide?.guideKey ?? null}
        />
      )}
      {profile.course.estimated && <Badge>{m.summary.courseEstimated}</Badge>}
    </div>
  );
}

/** 균형 규칙의 최소 회복은 0.5% 단위로 올린 값이라(5.9% → 6%) 다르면 함께 보인다 */
function ruleHint(profile: GoalProfile): string | undefined {
  const rule = profile.balance.find((b) => b.kind === 'recovery');
  if (!rule || rule.kind !== 'recovery' || !rule.enabled) return undefined;
  return rule.minPct !== profile.recovery.requiredPct ? m.stats.ruleMin(rule.minPct) : undefined;
}

function StatsPanel({ profile }: { profile: GoalProfile }) {
  const w = profile.statProfile.weights;
  const rec = profile.recovery;
  return (
    <div class="goal-stats">
      {profile.statProfile.order.map((k) => (
        <Stat key={k} label={m.stats.names[k]} value={Math.round(w[k] * 100)} unit="%" />
      ))}
      <Stat
        label={m.stats.recovery}
        value={rec.requiredPct}
        unit={m.stats.recoveryUnit}
        hint={ruleHint(profile)}
        help={m.stats.recoveryHelp({
          start: rec.conserveWindow.start,
          end: rec.conserveWindow.end,
          spurt: rec.spurtPct,
          stamina: rec.referenceStamina,
          free: rec.staminaWithoutRecovery,
          duel: rec.staminaDuel.eligible ? rec.staminaDuel.threshold : null,
          duelCoef: rec.staminaDuel.coefficient,
          extreme: rec.conserveMode === 'extreme',
        })}
        accent
      />
    </div>
  );
}

const GRADES: readonly SkillGrade[] = ['required', 'core', 'nice', 'none'];

/** 모든 스킬(접이식): 검색·등급·한국 미출시로 거른다. 거른 상태는 접었다 펴도 남는다 */
function AllSkills({
  rows,
  ranks,
  profile,
  selected,
  onSelect,
}: {
  rows: readonly SkillRow[];
  ranks: ReadonlyMap<string, number>;
  profile: GoalProfile;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const query = useSignal('');
  const grades = useSignal<ReadonlySet<SkillGrade>>(new Set());
  const unlocalized = useSignal(false);
  const visible = useMemo(
    () =>
      filterSkillRows(rows, {
        query: query.value,
        grades: grades.value,
        includeUnlocalized: unlocalized.value,
      }),
    [rows, query.value, grades.value, unlocalized.value],
  );
  const toggleGrade = (g: SkillGrade) => {
    const next = new Set(grades.value);
    if (next.has(g)) next.delete(g);
    else next.add(g);
    grades.value = next;
  };

  return (
    <Collapsible title={m.skills.all} look="row" value={m.skills.count(ranks.size)} plain>
      <div class="goal-stack">
        <div class="goal-row">
          <div class="goal-grow">
            <SearchInput
              label={m.skills.search}
              value={query.value}
              onChange={(q) => (query.value = q)}
            />
          </div>
        </div>
        <div class="goal-row goal-row--spread">
          <ChipGroup label={m.skills.gradeFilter}>
            {GRADES.map((g) => (
              <Chip key={g} selected={grades.value.has(g)} onClick={() => toggleGrade(g)}>
                {m.grades[g]}
              </Chip>
            ))}
            <Chip
              selected={unlocalized.value}
              onClick={() => (unlocalized.value = !unlocalized.value)}
            >
              {m.skills.unlocalized}
            </Chip>
          </ChipGroup>
          <span data-testid="goal-skill-count" aria-live="polite">
            {m.skills.count(visible.length)}
          </span>
        </div>
        <SkillTable
          rows={visible}
          displayRank={ranks}
          profile={profile}
          selected={selected}
          onSelect={onSelect}
          caption={m.skills.all}
          virtual
        />
      </div>
    </Collapsible>
  );
}

/** 균형 규칙(접이식)과 온존 극한 모드 */
function BalanceSection({ goal, profile }: { goal: Goal; profile: GoalProfile }) {
  return (
    <Collapsible
      title={m.balance.title}
      look="row"
      value={goal.balance ? m.balance.custom : m.balance.preset}
      plain
    >
      <div class="goal-stack">
        <div class="goal-row goal-row--spread">
          <HelpIcon label={m.balance.title}>{m.balance.help}</HelpIcon>
          <div class="goal-row">
            <Switch
              checked={goal.conserveMode === 'extreme'}
              onChange={(on) =>
                void editGoal(goal.id, (g) => ({
                  ...g,
                  conserveMode: on ? 'extreme' : 'normal',
                })).catch(saveFailed)
              }
              label={m.balance.extreme}
            />
            <HelpIcon label={m.balance.extreme}>{m.balance.extremeHelp}</HelpIcon>
          </div>
        </div>
        <BalanceEditor
          rules={profile.balance}
          custom={goal.balance != null}
          onChange={(rule) =>
            void editGoal(goal.id, (g) => setBalanceRule(g, profile.balance, rule)).catch(
              saveFailed,
            )
          }
          onReset={() =>
            void editGoal(goal.id, (g) => ({ ...g, balance: null }))
              .then(() => toast.success(m.balance.resetDone))
              .catch(saveFailed)
          }
        />
      </div>
    </Collapsible>
  );
}

/** 목표 프로필 본문 */
export function ProfileView({
  goal,
  profile,
  base,
}: {
  goal: Goal;
  profile: GoalProfile;
  base: BaseData;
}) {
  const today = todayKst.value;
  const selected = useSignal<string | null>(null);
  const rows = useMemo(() => skillRows(profile, base.index), [profile, base]);
  const ranks = useMemo(() => shownRanks(rows), [rows]);
  const top = useMemo(
    () => topSkills(rows.filter((r) => r.entry.localized || r.v.grade === 'required')),
    [rows],
  );
  const rail = courseRail(profile);
  const selRow = selected.value ? (rows.find((r) => r.v.skillId === selected.value) ?? null) : null;
  const select = (id: string) => (selected.value = id);

  return (
    <div class="goal-stack goal-stack--loose">
      <Summary goal={goal} profile={profile} today={today} />
      <div class="goal-section">
        <CourseRail
          label={m.summary.rail(profile.race.name)}
          length={profile.course.distance}
          endTick
          format={(x) => `${x}m`}
          segments={rail.segments}
          slopes={rail.slopes}
          markers={rail.markers}
          ranges={
            selRow
              ? selRow.v.zones.map((z) => ({ from: z.start, to: z.end, tone: 'accent' as const }))
              : []
          }
        />
        <RailLegend slopes={rail.slopes} />
      </div>
      <StatsPanel profile={profile} />
      <section class="goal-section" aria-labelledby="goal-top">
        <div class="goal-row goal-row--spread">
          <h2 id="goal-top" class="uma-heading">
            {m.skills.top}
          </h2>
          <span class="uma-muted">
            {m.stats.valuator}: {profile.valuator.label}
          </span>
        </div>
        {top.length === 0 ? (
          <EmptyState icon="book" title={m.skills.noCore} />
        ) : (
          <SkillTable
            rows={top}
            displayRank={ranks}
            profile={profile}
            selected={selected.value}
            onSelect={select}
            caption={m.skills.top}
          />
        )}
      </section>
      <div>
        <AllSkills
          rows={rows}
          ranks={ranks}
          profile={profile}
          selected={selected.value}
          onSelect={select}
        />
        <BalanceSection goal={goal} profile={profile} />
        <LinkList label={m.waysLabel} plain>
          <ActionRow
            description={m.stats.openStaminaNote}
            onClick={() => void intents.send('stamina.open', { fromGoal: true }).catch(saveFailed)}
          >
            {m.stats.openStamina}
          </ActionRow>
          {/* 완성 주자 분석(T20)과 공략 모음(T08). 기능끼리는 경로로만 잇는다 */}
          <LinkRow href="#/runners" description={m.stats.checkRunnerNote}>
            {m.stats.checkRunner}
          </LinkRow>
          <LinkRow href="#/guides" description={m.fromGuideNote}>
            {m.fromGuide}
          </LinkRow>
        </LinkList>
      </div>
      <WhyDrawer
        row={selRow}
        profile={profile}
        onClose={() => (selected.value = null)}
        onMark={(id, mark) =>
          void editGoal(goal.id, (g) => setSkillMark(g, id, mark === 'none' ? null : mark)).catch(
            saveFailed,
          )
        }
        onWeight={(id, w) =>
          void editGoal(goal.id, (g) => setSkillWeight(g, id, w)).catch(saveFailed)
        }
      />
    </div>
  );
}
