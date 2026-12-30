import { computed, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { ownership } from '@uma/feature-collection/selectors';
import { deckSelection, factorDeckChosen } from '@uma/feature-deck/selectors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { futureEvents } from '@uma/feature-future/selectors';
import {
  activeGoalEnded,
  activeGoalProfile,
  goalList,
  goalProfileStatus,
} from '@uma/feature-goal/selectors';
import { plannerTrainings } from '@uma/feature-planner/selectors';
import { currentRun } from '@uma/feature-training/selectors';
import { navigate, todayKst, usePlatform } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { Button, LinkList, LinkRow, PageHeader, Skeleton, StepRail } from '@uma/ui';
import { eventLine } from './events.ts';
import { m } from './messages.ts';
import {
  homePlan,
  parentsLeft,
  shortCompetition,
  type GoalInfo,
  type HomeInput,
  type HomePlan,
} from './plan.ts';
import './home.css';

function goalInfo(): HomeInput['goal'] {
  const status = goalProfileStatus.value;
  if (status === 'none') return null;
  const race = activeGoalProfile.value?.race;
  const ended = activeGoalEnded.value;
  // 목표를 계산하지 못했으면 날짜를 모른다. 끝나지 않은 것으로 보고 할 일을 그대로 보인다
  if (!race || ended === null)
    return status === 'error'
      ? { short: null, start: null, estimated: false, ended: false }
      : 'loading';
  return {
    short: race.competitionId ? shortCompetition(race.name) : null,
    start: race.startKr,
    estimated: race.status === 'estimated',
    ended,
  } satisfies GoalInfo;
}

/** 이만큼 기다려도 읽지 못한 값은 없는 것으로 본다 */
const WAIT_MS = 3000;
const waited = signal(false);

const input = (canTrain: boolean): HomeInput => {
  const own = ownership.ready.value ? ownership.all() : null;
  const deck = deckSelection.value;
  const steps = plannerTrainings.value;
  const list = factorIndividuals.list.value;
  return {
    today: todayKst.value,
    now: Date.now(),
    goal: goalInfo(),
    hasOwnership: own && (own.cards.size > 0 || own.ssr.size > 0),
    mainDeck: deck && deck.mainDeck.some(Boolean),
    factorDeck: factorDeckChosen.value,
    planner: { steps: steps.length, parentsLeft: parentsLeft(steps) },
    individuals: factorIndividuals.ready.value ? list.length : null,
    recent: list.slice(0, 3).map((i) => i.name),
    run: canTrain ? currentRun.value : null,
    canTrain,
    waited: waited.value,
  };
};

const withTraining = computed(() => homePlan(input(true)));
const withoutTraining = computed(() => homePlan(input(false)));

/** 목표의 코스와 각질: `교토 잔디 2000m, 선행`. 계산하지 못했으면 목표 이름 */
function courseText(p: GoalProfile | null): string | undefined {
  if (!p) return goalList.value.find((g) => g.active)?.name;
  const { trackName, ground, distance } = p.course;
  const course = [trackName, m.grounds[ground], `${distance}m`].filter(Boolean).join(' ');
  // 단일 레이스는 이름이 제목에 없으므로 앞에 둔다
  const race = p.race.competitionId || p.race.name.endsWith(`${distance}m`) ? null : p.race.name;
  return [race, course, m.paces[p.goal.pace]].filter(Boolean).join(', ');
}

function Now({ plan }: { plan: HomePlan }) {
  const note = plan.note ?? courseText(activeGoalProfile.value);
  return (
    <>
      <PageHeader kind="sentence" title={plan.title} note={note || undefined} />
      <div class="home-stack">
        {plan.steps && <StepRail label={m.stepsLabel} steps={plan.steps} />}
        <Button variant="primary" size="lg" block onClick={() => navigate(plan.action.to)}>
          {plan.action.label}
        </Button>
        {plan.rows.length > 0 && (
          <LinkList label={m.rowsLabel} plain>
            {plan.rows.map((r) => (
              <LinkRow key={r.id} href={`#${r.to}`} description={r.description} meta={r.meta}>
                {r.label}
              </LinkRow>
            ))}
          </LinkList>
        )}
      </div>
    </>
  );
}

function Events() {
  const events = futureEvents.upcoming.value.slice(0, 3);
  return (
    <section aria-labelledby="home-events">
      <h2 class="uma-heading home-heading" id="home-events">
        {m.events.title}
      </h2>
      {events.length === 0 ? (
        <p class="uma-muted">{m.events.none}</p>
      ) : (
        <LinkList label={m.events.title} plain>
          {events.map((e) => {
            const line = eventLine(e, todayKst.value);
            return (
              <LinkRow
                key={e.event.id}
                href="#/future/events"
                description={line.description}
                meta={line.meta}
                metaTone={line.urgent ? 'accent' : undefined}
              >
                {e.event.name}
              </LinkRow>
            );
          })}
        </LinkList>
      )}
      <LinkList label={m.events.all} plain>
        <LinkRow href="#/future/events">
          <span class="uma-muted">{m.events.all}</span>
        </LinkRow>
      </LinkList>
    </section>
  );
}

/**
 * 홈(docs/05 4장·8장, T30): 지금 할 일을 말하는 문장 하나와 큰 버튼 하나, 준비 단계, 나머지는 행.
 * 다른 기능은 selector로만 읽는다. 무엇을 보일지는 `plan.ts`가 정한다.
 */
export default function HomePage() {
  const plan = (usePlatform().has('overlayWindow') ? withTraining : withoutTraining).value;
  const loading = plan === null;
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => (waited.value = true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [loading]);
  return (
    <div class="home-grid">
      <div>
        {plan ? (
          <Now plan={plan} />
        ) : (
          <div aria-busy="true">
            <h1 class="uma-visually-hidden">{m.title}</h1>
            <p class="uma-visually-hidden" role="status">
              {m.loading}
            </p>
            <Skeleton lines={4} />
          </div>
        )}
      </div>
      <Events />
    </div>
  );
}
