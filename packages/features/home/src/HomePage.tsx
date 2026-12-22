import { computed } from '@preact/signals';
import { ownership } from '@uma/feature-collection/selectors';
import { deckSelection } from '@uma/feature-deck/selectors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { futureEvents } from '@uma/feature-future/selectors';
import { activeGoalProfile, goalList, goalProfileStatus } from '@uma/feature-goal/selectors';
import { plannerTrainings } from '@uma/feature-planner/selectors';
import { Badge, LinkList, LinkRow, PageHeader } from '@uma/ui';
import { m } from './messages.ts';
import { nextTodos, parentsLeft, TODO_ICON } from './todos.ts';
import './home.css';

const todos = computed(() => {
  const own = ownership.ready.value
    ? (() => {
        const a = ownership.all();
        return a.cards.size > 0 || a.ssr.size > 0;
      })()
    : null;
  const status = goalProfileStatus.value;
  const deck = deckSelection.value;
  const steps = plannerTrainings.value;
  return nextTodos({
    hasOwnership: own,
    hasGoal: status === 'none' ? false : true,
    deckStarted: deck ? deck.mainDeck.some(Boolean) : null,
    planner: { steps: steps.length, parentsLeft: parentsLeft(steps) },
    individuals: factorIndividuals.ready.value ? factorIndividuals.list.value.length : null,
  });
});

/** 05.12 같은 짧은 날짜(한국 날짜 문자열 YYYY-MM-DD에서) */
const shortDate = (iso: string) => `${iso.slice(5, 7)}.${iso.slice(8, 10)}`;

function GoalCard() {
  const status = goalProfileStatus.value;
  if (status === 'none') {
    return (
      <LinkList label={m.goal.title}>
        <LinkRow href="#/goal?new=1" icon="target" meta={m.goal.set}>
          <span class="uma-muted">{m.goal.none}</span>
        </LinkRow>
      </LinkList>
    );
  }
  const profile = activeGoalProfile.value;
  const name = profile?.goal.name ?? goalList.value.find((g) => g.active)?.name ?? '';
  return (
    <LinkList label={m.goal.title}>
      <LinkRow href="#/goal" icon="target" meta={profile ? m.paces[profile.goal.pace] : undefined}>
        <span class="uma-strong">{name}</span>
        {profile && <span class="uma-muted home-sub">{profile.race.name}</span>}
      </LinkRow>
    </LinkList>
  );
}

/**
 * 홈(docs/05 3장·8장): 현재 목표, 다음 할 일 3개, 다가오는 일정 5개, 최근 개체.
 * 다른 기능은 selector로만 읽는다. 나머지는 각 화면으로 가서 본다.
 */
export default function HomePage() {
  const list = todos.value;
  const events = futureEvents.upcoming.value.slice(0, 5);
  const recent = factorIndividuals.list.value.slice(0, 3);
  return (
    <>
      <PageHeader title={m.title} />
      <div class="home-grid">
        <section class="home-section" aria-labelledby="home-goal">
          <h2 class="uma-section-title" id="home-goal">
            {m.goal.title}
          </h2>
          <GoalCard />
        </section>

        <section class="home-section" aria-labelledby="home-todo">
          <h2 class="uma-section-title" id="home-todo">
            {m.todo.title}
          </h2>
          {list.length === 0 ? (
            <p class="uma-muted">{m.todo.none}</p>
          ) : (
            <LinkList label={m.todo.title}>
              {list.map((t) => (
                <LinkRow key={t.id} href={`#${t.to}`} icon={TODO_ICON[t.id]}>
                  {t.label}
                </LinkRow>
              ))}
            </LinkList>
          )}
        </section>

        <section class="home-section" aria-labelledby="home-events">
          <h2 class="uma-section-title" id="home-events">
            {m.events.title}
          </h2>
          {events.length === 0 ? (
            <p class="uma-muted">{m.events.none}</p>
          ) : (
            <LinkList label={m.events.title}>
              {events.map((e) => (
                <LinkRow
                  key={e.event.id}
                  href="#/future"
                  icon="calendar"
                  meta={
                    <>
                      {e.estimated && <Badge>{m.events.estimated}</Badge>}
                      {shortDate(e.date)}
                    </>
                  }
                >
                  {e.event.name}
                </LinkRow>
              ))}
            </LinkList>
          )}
        </section>

        {recent.length > 0 && (
          <section class="home-section" aria-labelledby="home-recent">
            <h2 class="uma-section-title" id="home-recent">
              {m.recent.title}
            </h2>
            <LinkList label={m.recent.title}>
              {recent.map((i) => (
                <LinkRow key={i.id} href="#/factors" icon="star">
                  {i.name}
                </LinkRow>
              ))}
            </LinkList>
          </section>
        )}
      </div>
    </>
  );
}
