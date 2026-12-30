import { activeGoalProfile } from '@uma/feature-goal/selectors';
import {
  choiceLabels,
  hasChoices,
  matchEventTitle,
  plannedNow,
  choiceHints,
  summarizeChoice,
} from '@uma/domain/training';
import { Badge, Button, Chip, ChipGroup, EmptyState } from '@uma/ui';
import { useState } from 'preact/hooks';
import { deckEvents, names } from './data.ts';
import { m } from './messages.ts';
import { describeChoice, gradeOf, isImportant, ownerLabel } from './model.ts';
import { MyEventView } from './MyEvents.tsx';
import { choiceNow, noChoiceNow } from './overlay-state.ts';
import { ChoiceMark, NoChoice, PlannedMark } from './PlannedMarks.tsx';
import { plannedFirst, plannedView } from './planned-view.ts';
import { EventPickDialog } from './Review.tsx';
import { assignEvent, myEventDraft, myEventIndex, requestSaveEvent, state } from './state.ts';

/** 이벤트 하나: 지금 이벤트의 선택지 결과(데이터 → 내 기록 순). 못 찾으면 저장·직접 고르기 */
export function HelperTab() {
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
  // 훈련 이름·이야기처럼 고를 것이 없으면 못 찾은 것으로 알리지 않는다(D141). 선택지를 못 읽었을 수도 있어 저장은 남긴다
  const quiet = !hasChoices(cur.choices);
  if (!ev)
    return (
      <>
        <EmptyState
          icon={quiet ? 'info' : 'warning'}
          title={`${quiet ? m.helper.noChoice : m.helper.unmatched}: ${cur.title ?? ''}`}
          action={
            <span class="training-bar">
              {/* 처음 보는 이벤트 기록(TRN-10): 자동 저장하지 않고 사용자가 누를 때만 */}
              {myEventDraft.value && (
                <Button
                  variant={quiet ? 'secondary' : 'primary'}
                  icon="plus"
                  onClick={() => requestSaveEvent()}
                >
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
  const labels = choiceLabels(ev, cur);
  const advice = choiceNow.value;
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
      {noChoiceNow.value && <NoChoice text={noChoiceNow.value} />}
      <ul class="training-rows">
        {plannedFirst(ev.event.choices, (c) => c.index === planned?.choiceIndex).map((c) => {
          const sum = summarizeChoice(c);
          const effects = describeChoice(sum);
          const label = labels[ev.event.choices.indexOf(c)] ?? m.helper.choice(c.index);
          return (
            <li key={c.index} class="training-choice">
              {planned?.choiceIndex === c.index && <PlannedMark planned={plannedView(planned)} />}
              {advice?.choiceIndex === c.index && <ChoiceMark reason={advice.reason} />}
              <span class="training-choice__label">
                <strong>{label}</strong>
                {sum.branched && <Badge tone="neutral">{m.helper.branched}</Badge>}
              </span>
              <ChipGroup label={label}>
                {effects.map((t) => {
                  // 조건이 붙은 칩 하나에 힌트가 여럿일 수 있다
                  const imp = choiceHints(sum).some(
                    (h) => t.includes(h.name) && isImportant(gradeOf(profile, h.skillId)),
                  );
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
      {picker}
    </div>
  );
}
