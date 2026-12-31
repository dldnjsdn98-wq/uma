import { useSignal } from '@preact/signals';
import { intents } from '@uma/runtime';
import { Badge, Button, Drawer, toast } from '@uma/ui';
import { loadCompetitions, loadCoursesIndex } from './data.ts';
import type { EventRow } from './event-rows.ts';
import { keepDates } from './keep-dates.tsx';
import { fmtDate, m } from './messages.ts';
import { estimatedTip, goalTargetFor, listedCompetition } from './model.ts';
import { Opinions, eventOpinionTarget } from './Opinions.tsx';
import { RewardCell, hasReward } from './rewards.tsx';

/** 일정 상세 드로어. 챔피언스 미팅·리그 오브 히어로스는 목표로 보낼 수 있다 */
export function EventDrawer({
  row: sel,
  today,
  onClose,
}: {
  row: EventRow | null;
  today: string;
  onClose: () => void;
}) {
  const canSetGoal = intents.has('goal.setActive');
  /** 정하는 중(늦게 끝난 앞의 것이 나중에 고른 목표를 덮지 않게 다시 누르지 못한다) */
  const setting = useSignal(false);
  const setGoal = async (r: EventRow) => {
    // goal.setActive는 GoalTarget을 받는다(T06 계약): 목표의 대회 목록, 없으면 경기장·거리·마장으로 찾는다
    if (setting.value) return;
    setting.value = true;
    try {
      // 대회 목록은 없어도 코스로 찾을 수 있다. 목록에 있으면 코스 자료가 없어도 된다
      const competitions = await loadCompetitions().catch(() => null);
      const race =
        listedCompetition(r.e, competitions ?? []) ?? goalTargetFor(r.e, await loadCoursesIndex());
      if (!race) throw new Error('코스 없음');
      await intents.send('goal.setActive', { race, name: r.e.name });
      toast.success(competitions ? m.actions.goalSet : m.actions.goalSetByCourse);
    } catch {
      toast.error(m.actions.goalFailed);
    } finally {
      setting.value = false;
    }
  };
  return (
    <Drawer
      open={!!sel}
      onClose={onClose}
      title={sel?.e.name ?? ''}
      titleExtra={sel?.estimated ? <Badge tone="warn">{m.badge.estimated}</Badge> : undefined}
      footer={
        sel &&
        canSetGoal &&
        (sel.end ?? sel.date) >= today &&
        sel.e.course?.distance != null &&
        (sel.e.kind === 'champions-meeting' || sel.e.kind === 'league-of-heroes') ? (
          <Button
            variant="primary"
            icon="target"
            loading={setting.value}
            onClick={() => void setGoal(sel)}
          >
            {m.actions.setGoal}
          </Button>
        ) : undefined
      }
    >
      {sel && (
        <div class="future-stack">
          <EventDetail row={sel} today={today} />
          <Opinions target={eventOpinionTarget(sel.e.id)} />
        </div>
      )}
    </Drawer>
  );
}

function EventDetail({ row: r, today }: { row: EventRow; today: string }) {
  const { e } = r;
  return (
    <dl class="future-dl">
      <dt>{m.events.date}</dt>
      <dd>
        {keepDates(
          `${fmtDate(r.date, today)}${r.end ? ` ~ ${fmtDate(r.end, today)}` : ''}${r.estimated ? ` (${m.events.approx})` : ''}`,
        )}
      </dd>
      {r.estimated && (
        <>
          <dt>{m.badge.basis}</dt>
          <dd>{estimatedTip(e.dates)}</dd>
        </>
      )}
      {e.dates.jpDate && (
        <>
          <dt>{m.events.jpDate}</dt>
          <dd>{keepDates(fmtDate(e.dates.jpDate, today))}</dd>
        </>
      )}
      {e.nameJa && e.nameJa !== e.name && (
        <>
          <dt>{m.events.name}</dt>
          <dd lang="ja">{e.nameJa}</dd>
        </>
      )}
      {(e.course || e.summary) && (
        <>
          <dt>{m.events.summary}</dt>
          <dd>
            {e.course && (
              <div>{m.events.course(e.course.trackName, e.course.ground, e.course.distance)}</div>
            )}
            {e.summary && <div lang={e.nameJa ? 'ja' : undefined}>{e.summary}</div>}
          </dd>
        </>
      )}
      {hasReward(r) && (
        <>
          <dt>{m.events.reward}</dt>
          <dd>
            <RewardCell r={r} named />
          </dd>
        </>
      )}
      {e.sources.length > 0 && (
        <>
          <dt>{m.events.source}</dt>
          <dd>
            {e.sources.map((s, i) => (
              <div key={i}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.name}
                  </a>
                ) : (
                  s.name
                )}
                {s.checkedAt && <small> ({s.checkedAt})</small>}
              </div>
            ))}
          </dd>
        </>
      )}
    </dl>
  );
}
