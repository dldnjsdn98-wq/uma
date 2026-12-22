import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { matchEventTitle, missedSkills, plannedNow, summarizeChoice } from '@uma/domain/training';
import { Badge, Button, Chip, ChipGroup, EmptyState } from '@uma/ui';
import { useState } from 'preact/hooks';
import { deckEvents, names } from './data.ts';
import { m } from './messages.ts';
import { describeChoice, gradeOf, isImportant, ownerLabel } from './model.ts';
import { MyEventView } from './MyEvents.tsx';
import { MissedSkills, PlannedMark } from './PlannedMarks.tsx';
import { missedView, plannedFirst, plannedView } from './planned-view.ts';
import { EventPickDialog } from './Review.tsx';
import { assignEvent, myEventDraft, myEventIndex, requestSaveEvent, state } from './state.ts';

/** 이벤트 선택지 탭: 지금 이벤트의 선택지 결과(데이터 → 내 기록 순). 못 찾으면 저장·직접 고르기 */
export function HelperTab() {
  const idx = deckEvents.value?.index;
  return (
    <div class="training-stack">
      <CurrentEvent />
      {idx && <MissedSkills missed={missedView(missedSkills(state.value, idx))} />}
    </div>
  );
}

function CurrentEvent() {
  const s = state.value;
  const d = deckEvents.value;
  const cur = s.current;
  const profile = activeGoalProfile.value;
  const [pick, setPick] = useState(false);
  if (!cur) return <EmptyState icon="info" title={m.helper.none} />;
  const ev = cur.eventId && d ? d.index.byId(cur.eventId) : null;
  // 데이터에 없고 내 기록(TRN-10)으로 맞춘 이벤트
  const mine = !ev && cur.myEventId ? myEventIndex.value.byId(cur.myEventId) : undefined;
  if (mine) return <MyEventView ev={mine} />;
  const picker = (
    <EventPickDialog
      open={pick}
      onClose={() => setPick(false)}
      onPick={(id) => {
        assignEvent(cur.key, id);
        setPick(false);
      }}
    />
  );
  if (!ev)
    return (
      <>
        <EmptyState
          icon="warning"
          title={`${m.helper.unmatched}: ${cur.title ?? ''}`}
          action={
            <span class="training-bar">
              {/* 처음 보는 이벤트 기록(TRN-10): 자동 저장하지 않고 사용자가 누를 때만 */}
              {myEventDraft.value && (
                <Button variant="primary" icon="plus" onClick={() => requestSaveEvent()}>
                  {m.myEvents.saveThis}
                </Button>
              )}
              <Button onClick={() => setPick(true)}>{m.helper.pick}</Button>
            </span>
          }
        />
        {picker}
      </>
    );
  const planned = d && plannedNow(s, d.index);
  const others =
    d && cur.title ? matchEventTitle(d.index, cur.title).filter((x) => x.id !== ev.event.id) : [];
  return (
    <div class="training-stack">
      <div class="training-bar">
        <strong>{ev.event.nameKo}</strong>
        <Badge tone="neutral">{ownerLabel(ev.owner, names)}</Badge>
        {others.length > 0 && (
          <Badge tone="warn" icon="warning">
            {m.review.title}
          </Badge>
        )}
        <span class="training-spacer" />
        <Button size="sm" variant="ghost" onClick={() => setPick(true)}>
          {m.helper.pick}
        </Button>
      </div>
      <ul class="training-rows">
        {plannedFirst(ev.event.choices, (c) => c.index === planned?.choiceIndex).map((c) => {
          const sum = summarizeChoice(c);
          const effects = describeChoice(sum);
          return (
            <li key={c.index} class="training-choice">
              {planned?.choiceIndex === c.index && <PlannedMark planned={plannedView(planned)} />}
              <span class="training-choice__label">
                <strong>{c.label ?? m.helper.choice(c.index)}</strong>
                {sum.branched && <Badge tone="neutral">{m.helper.branched}</Badge>}
              </span>
              <ChipGroup label={c.label ?? m.helper.choice(c.index)}>
                {effects.map((t) => {
                  const hint = sum.hints.find((h) => t.includes(h.name));
                  const imp = hint && isImportant(gradeOf(profile, hint.skillId));
                  return (
                    <Chip key={t} {...(imp ? { icon: 'star' as const } : {})}>
                      {t}
                    </Chip>
                  );
                })}
              </ChipGroup>
            </li>
          );
        })}
      </ul>
      {d?.attribution && <p class="uma-muted">{d.attribution}</p>}
      {picker}
    </div>
  );
}
