import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Competition } from '@uma/schema/data';
import type { GoalPace, GoalTarget } from '@uma/schema/goal';
import { ActionRow, Button, Collapsible, Dialog, LinkList, Segmented } from '@uma/ui';
import { NameField, ValuatorField, type GoalDraft } from './draft.tsx';
import type { BaseData } from './data.ts';
import { m } from './messages.ts';
import { competitionDay, defaultCompetition, otherUpcoming } from './model.ts';
import { RunnerPicker } from './RunnerPicker.tsx';
import { CompetitionFields, CustomFields, RaceFields } from './TargetFields.tsx';

/** pick·detail은 같은 물음(어느 대회)의 두 화면이다. detail은 목록에 없는 대회·레이스·조건을 넣는 곳 */
type Page = 'pick' | 'detail' | 'pace' | 'runner';
const STEP_OF: Record<Page, number> = { pick: 1, detail: 1, pace: 2, runner: 3 };
const PACES = ['escape', '1', '2', '3', '4'] as const;
const s = m.steps;

const courseText = (c: Competition) =>
  [c.trackName, m.grounds[c.ground], `${c.distance}m`].filter(Boolean).join(' ');

/** 새 목표 만들기: 대회, 각질, 우마무스메를 한 번에 하나씩 묻는다(T30). 고치기는 GoalEditor의 한 장짜리 폼 */
export function NewGoalDialog({
  draft,
  base,
  today,
  onClose,
}: {
  draft: GoalDraft;
  base: BaseData;
  today: string;
  onClose: () => void;
}) {
  const { target } = draft;
  const [page, setPage] = useState<Page>('pick');
  // 목록에 없는 것을 넣고 온 길이면 [이전]도 그 화면으로 돌아간다
  const [fromDetail, setFromDetail] = useState(false);

  // 단계가 바뀌면 누른 버튼이 사라진다. 새 물음을 읽어 주도록 제목에 포커스를 둔다
  const title = useRef<HTMLSpanElement>(null);
  const shown = useRef(page);
  useLayoutEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    title.current?.focus();
  }, [page]);

  const toPace = (detail: boolean) => {
    setFromDetail(detail);
    setPage('pace');
  };
  const openDetail = (kind: GoalTarget['kind']) => {
    draft.setKind(kind);
    setPage('detail');
  };
  const back: Record<Page, Page | null> = {
    pick: null,
    detail: 'pick',
    pace: fromDetail ? 'detail' : 'pick',
    runner: 'pace',
  };
  const prev = back[page];

  const next = {
    pick: null,
    detail: { label: s.chooseTarget[target.kind], run: () => toPace(true) },
    pace: { label: s.choosePace(m.paces[draft.pace]), run: () => setPage('runner') },
    runner: { label: s.create, run: () => void draft.save() },
  }[page];

  return (
    <Dialog
      open
      onClose={onClose}
      size="md"
      title={
        <span ref={title} tabIndex={-1}>
          <span class="uma-visually-hidden">{m.editor.titleNew}: </span>
          {page === 'detail' ? s.detailTitle[target.kind] : s.title[page]}
        </span>
      }
      footer={
        next && (
          <div class="goal-next">
            {prev && (
              <Button variant="ghost" size="lg" onClick={() => setPage(prev)}>
                {s.prev}
              </Button>
            )}
            <Button variant="primary" size="lg" block loading={draft.saving} onClick={next.run}>
              {next.label}
            </Button>
          </div>
        )
      }
    >
      <div class="goal-stack">
        <p class="uma-caption">{s.progress(STEP_OF[page], 3)}</p>
        {page === 'pick' && (
          <PickCompetition
            base={base}
            today={today}
            current={target.kind === 'competition' ? target.competitionId : null}
            onPick={(competitionId) => {
              draft.setTarget({ kind: 'competition', competitionId });
              toPace(false);
            }}
            onDetail={openDetail}
          />
        )}
        {page === 'detail' && (
          <div class="goal-stack">
            {target.kind === 'competition' && (
              <CompetitionFields target={target} patch={draft.patch} base={base} />
            )}
            {target.kind === 'race' && (
              <RaceFields target={target} patch={draft.patch} base={base} />
            )}
            {target.kind === 'custom' && (
              <CustomFields
                target={target}
                patch={draft.patch}
                base={base}
                bannedText={draft.bannedText}
                onBannedText={draft.setBannedText}
              />
            )}
          </div>
        )}
        {page === 'pace' && (
          <Segmented<GoalPace>
            label={m.editor.pace}
            value={draft.pace}
            onChange={draft.setPace}
            items={PACES.map((v) => ({ value: v, label: m.paces[v] }))}
            block
          />
        )}
        {page === 'runner' && (
          <div class="goal-stack goal-stack--loose">
            <div class="goal-stack">
              <p>{s.runnerNote}</p>
              <RunnerPicker value={draft.runner} onChange={draft.setRunner} fit={draft.fit} />
            </div>
            <Collapsible title={s.more} look="row" plain>
              <div class="goal-stack">
                <NameField draft={draft} />
                <ValuatorField draft={draft} />
              </div>
            </Collapsible>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** 가장 가까운 대회 하나를 큰 버튼으로 권하고, 다른 길은 행으로 둔다 */
function PickCompetition({
  base,
  today,
  current,
  onPick,
  onDetail,
}: {
  base: BaseData;
  today: string;
  /** 골라 두었던 대회([이전]으로 돌아왔을 때) */
  current: string | null;
  onPick: (competitionId: string) => void;
  onDetail: (kind: GoalTarget['kind']) => void;
}) {
  const lead =
    base.competitions.find((c) => c.id === current) ?? defaultCompetition(base.competitions, today);
  const others = otherUpcoming(base.competitions, today, lead?.id);
  return (
    <div class="goal-stack goal-stack--loose">
      {lead && (
        <div class="goal-stack">
          <ul class="uma-rows uma-rows--plain">
            <li class="uma-row">
              <span class="uma-row__main uma-row__main--wrap">
                <span class="uma-heading">{lead.name}</span>{' '}
                <span class="uma-row__desc">{courseText(lead)}</span>
              </span>{' '}
              <span class="uma-row__meta">{s.day(competitionDay(lead, today))}</span>
            </li>
          </ul>
          <Button variant="primary" size="lg" block onClick={() => onPick(lead.id)}>
            {s.chooseTarget.competition}
          </Button>
        </div>
      )}
      {others.length > 0 && (
        <LinkList label={s.others} plain>
          {others.map((c) => (
            <ActionRow
              key={c.id}
              description={courseText(c)}
              meta={s.day(competitionDay(c, today))}
              onClick={() => onPick(c.id)}
            >
              {c.name}
            </ActionRow>
          ))}
        </LinkList>
      )}
      <LinkList label={s.otherWays} plain>
        {(['competition', 'race', 'custom'] as const).map((kind) => (
          <ActionRow key={kind} onClick={() => onDetail(kind)}>
            <span class="uma-muted">{s.ways[kind]}</span>
          </ActionRow>
        ))}
      </LinkList>
    </div>
  );
}
