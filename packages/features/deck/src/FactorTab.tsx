import type { RefObject } from 'preact';
import { blockedCards, type TargetSkill } from '@uma/domain/deck';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { listedCards } from '@uma/feature-collection/selectors';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Collapsible,
  HelpIcon,
  ImageCard,
  PageHeader,
  Picker,
  type PickerOption,
} from '@uma/ui';
import { save } from './actions.ts';
import { AdvancedOptions } from './AdvancedOptions.tsx';
import { CasesPanel } from './cases/CasesPanel.tsx';
import { cm } from './cases/messages.ts';
import { caseCards } from './cases/model.ts';
import { ChoiceLines, choiceCards, DeckCards } from './DeckCards.tsx';
import {
  DeckAction,
  deckRows,
  DeckSwitch,
  difference,
  DifferenceLines,
  LostCards,
} from './DeckPicker.tsx';
import { DeckSkills } from './DeckSkills.tsx';
import { DeckTree } from './DeckTree.tsx';
import { MainOverlap } from './MainOverlap.tsx';
import { skipsMain } from './main-skills.ts';
import { m } from './messages.ts';
import { deckChoices, pickCards, type Design, type DesignContext } from './model.ts';
import { traineeId } from './store.ts';
import {
  ExcludedSkills,
  ExtraCards,
  MissingSkills,
  missingTargets,
  RequiredSkills,
} from './SkillLines.tsx';
import { SlotDrawer } from './SlotDrawer.tsx';
import type { ShownDesign } from './useDesign.ts';
import { useSupportEvents } from './useSupportEvents.ts';
import { openCases } from './view.ts';

/** 인자작 대상과 가계도 계획 */
function Trainee({
  ctx,
  traineeBox,
}: {
  ctx: DesignContext;
  /** 대상 검색 칸을 감싼 상자. [대상 고르기]가 안의 input에 초점을 준다(Picker가 ref를 받지 않는다) */
  traineeBox: RefObject<HTMLDivElement>;
}) {
  const { data, state } = ctx;
  const traineeOptions = useMemo<PickerOption[]>(
    () =>
      listedCards(data.catalog, { includeUpcoming: ctx.includeUpcoming, today: ctx.today }).map(
        (c) => ({
          value: c.id,
          label: c.display.label,
          keywords: [c.nameJa, c.id],
          prefix: (
            <img src={assetUrl('cards', c.id, 32, ASSET_BASE)} alt="" width={24} height={24} />
          ),
        }),
      ),
    // 보유(등록한 미출시 카드)와 일정 보정도 목록을 바꾼다. 바뀌면 ctx가 새로 만들어진다(D234)
    [ctx],
  );

  const id = traineeId(state);
  const current = id ? data.catalog.card(id) : undefined;

  return (
    <div class="deck-section">
      {id && (
        <div class="deck-row" role="group" aria-label={m.trainee.label}>
          <ImageCard src={assetUrl('cards', id, 48, ASSET_BASE)} alt="" size={48} />
          <span class="uma-strong">{current?.display.label ?? id}</span>
          {state.plan && (
            <>
              <Badge tone="accent" icon="tree">
                {m.trainee.plan}
              </Badge>
              <HelpIcon>{m.trainee.planHelp}</HelpIcon>
              <Button size="sm" variant="ghost" onClick={() => void save({ plan: null })}>
                {m.trainee.clearPlan}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void save({ trainee: null, plan: null })}
          >
            {m.trainee.clear}
          </Button>
        </div>
      )}
      <div ref={traineeBox} class="deck-section">
        {!id && <span class="uma-muted">{m.trainee.label}</span>}
        <Picker
          label={m.trainee.label}
          placeholder={m.trainee.placeholder}
          mode="popover"
          limit={30}
          options={traineeOptions}
          value={id}
          onChange={(v) => void save({ trainee: v, plan: null })}
        />
      </div>
    </div>
  );
}

const NO_OTHERS: readonly Design[] = [];
const isCovered = (t: TargetSkill) => t.status === 'deck' || t.status === 'body';

/** 이 덱으로 핵심 스킬을 몇 개 챙기는지. 무엇을 기준으로 세는지는 ⓘ에 둔다 */
function Title({ data, design }: { data: DesignContext['data']; design: Design }) {
  const { guide } = design;
  // 못 찾아도 내부 키는 보이지 않는다
  const guideName = data.guides.find((g) => g.key === guide?.guideKey)?.title ?? m.guideFallback;
  const { targets, covered } = design.coverage;
  const listed = targets.filter((t) => t.guide).length;
  return (
    <PageHeader
      kind="sentence"
      title={m.headline(covered, targets.length)}
      extra={
        <HelpIcon label={m.stat.coverage}>
          {guide
            ? m.stat.guideHelp(guideName, guide.prioritySource, listed < targets.length)
            : m.stat.coverageHelp}
        </HelpIcon>
      }
    />
  );
}

/** 공략이 적은 스킬 가운데 [챙기는 수, 모두] */
const guideCount = (design: Design): [number, number] => {
  const listed = design.coverage.targets.filter((t) => t.guide);
  return [listed.filter(isCovered).length, listed.length];
};

/** 보고 있는 덱. 지금 쓰는 덱이 아니면 고를 이벤트 선택지를 따로 읽어 붙인다 */
function useViewed({ ctx, design: used, best, others }: Omit<ShownDesign, 'lost' | 'retryEvents'>) {
  const [key, setKey] = useState<string | null>(null);
  const rows = useMemo(() => deckRows({ design: used, best, others }), [used, best, others]);
  const mine = rows.find((r) => r.design === used)!;
  // 추천이 바뀌어 보던 덱이 없어지면 지금 쓰는 덱을 보인다
  const row = rows.find((r) => r.key === key) ?? mine;
  const { events } = useSupportEvents(
    useMemo(() => (row === mine ? [] : pickCards(ctx, row.design)), [ctx, row, mine]),
  );
  const design = useMemo(
    () =>
      row === mine || !events
        ? row.design
        : { ...row.design, choices: deckChoices(ctx, row.design, events.byCard) },
    [ctx, row, mine, events],
  );
  return { rows, design, value: row.key, used: row === mine, setKey };
}

/**
 * 인자작 덱(docs/05 4장): 몇 개를 챙기는지 → 덱 바꿔 보기 → 카드 6장 → 이 덱 쓰기. 나머지와 조건은 그 아래 행에 둔다.
 * 화면의 내용은 모두 보고 있는 덱의 것이다
 */
export function FactorTab({
  ctx,
  design: current,
  best = current,
  others = NO_OTHERS,
  lost = null,
  retryEvents = null,
}: Pick<ShownDesign, 'ctx' | 'design'> & Partial<ShownDesign>) {
  const { data, state } = ctx;
  const { rows, design, value, used, setKey } = useViewed({ ctx, design: current, best, others });
  const nothingLeft =
    skipsMain(state) && !design.coverage.targets.length && !design.slots.some(Boolean);
  const chosen = used && lost !== null;
  const missing = missingTargets(design);
  const blockedFor = useMemo(() => {
    const cards = caseCards(ctx, design);
    return (skillId: string) => blockedCards(cards, skillId);
  }, [ctx, design.trainee]);
  const choices = choiceCards(design);
  const diff = difference(ctx, design, best);
  const differs = diff.more.length + diff.less.length > 0;
  const [guided, listed] = guideCount(design);
  const [selected, setSelected] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const casesBox = useRef<HTMLDivElement>(null);
  // 다른 기능이 스킬을 넘기면(deck.wantSkills) 카드 찾기를 펼치고 그리로 옮긴다
  const asked = openCases.value;
  useEffect(() => {
    if (!asked) return;
    setFinding(true);
    openCases.value = false;
    casesBox.current?.scrollIntoView?.({ block: 'start' });
  }, [asked]);
  const traineeBox = useRef<HTMLDivElement>(null);
  const focusTrainee = () => traineeBox.current?.querySelector('input')?.focus();

  return (
    <div class="deck-page">
      <div class="deck-main">
        {nothingLeft ? (
          <>
            <PageHeader kind="sentence" title={m.overlap.nothingTitle} />
            <p role="status">{m.overlap.nothingLeft}</p>
          </>
        ) : (
          <>
            <Title data={data} design={design} />
            <div class="deck-section">
              <DeckSwitch rows={rows} value={value} onChange={setKey} />
              {chosen && <p class="deck-note uma-muted">{m.options.chosen}</p>}
              {differs ? (
                <p class="deck-note uma-muted">{m.options.diff(diff.more, diff.less)}</p>
              ) : (
                listed > 0 && <p class="deck-note uma-muted">{m.guideNote(guided, listed)}</p>
              )}
            </div>
            {chosen && <LostCards ctx={ctx} lost={lost} />}
            <DeckCards ctx={ctx} design={design} onPick={setSelected} />
            <DeckAction
              key={value}
              ctx={ctx}
              design={design}
              chosen={chosen}
              lost={!!lost?.length}
            />
          </>
        )}
        {retryEvents && (
          <div class="deck-row" role="alert">
            {cm.failed}
            <Button size="sm" onClick={retryEvents}>
              {cm.retry}
            </Button>
          </div>
        )}
      </div>

      <div class="deck-side">
        <div>
          <Collapsible
            look="row"
            plain
            title={m.missing.title}
            value={m.count(missing.targets.length)}
          >
            <MissingSkills data={data} {...missing} onPick={setSelected} blockedFor={blockedFor} />
          </Collapsible>
          <Collapsible
            look="row"
            plain
            title={m.options.got}
            value={m.count(design.coverage.covered)}
          >
            <DeckSkills ctx={ctx} design={design} onPick={setSelected} />
          </Collapsible>
          {differs && (
            <Collapsible
              look="row"
              plain
              title={m.options.diffTitle}
              value={m.count(diff.more.length + diff.less.length)}
            >
              <DifferenceLines {...diff} />
            </Collapsible>
          )}
          {choices.length > 0 && (
            <Collapsible
              look="row"
              plain
              title={m.choices}
              value={m.count(choices.reduce((n, c) => n + c.n, 0))}
            >
              <ChoiceLines data={data} design={design} onPick={setSelected} />
            </Collapsible>
          )}
          <RequiredSkills ctx={ctx} design={design} onPick={setSelected} blockedFor={blockedFor} />
          <Collapsible look="row" plain title={m.tree.title}>
            <DeckTree
              ctx={ctx}
              design={design}
              selected={selected}
              onPick={setSelected}
              onPickTrainee={focusTrainee}
            />
          </Collapsible>
          <Collapsible look="row" plain title={m.extra.title}>
            <ExtraCards data={data} design={design} onPick={setSelected} />
          </Collapsible>
          <Collapsible look="row" plain title={m.stat.deck} value={m.n0(design.total)}>
            <ul class="deck-lines">
              <li>{m.stat.deckHelp}</li>
              {listed > 0 && <li>{m.guideNote(guided, listed)}</li>}
              {design.required.length > 0 && (
                <li>{m.stat.requiredNote(design.requiredCovered, design.required.length)}</li>
              )}
            </ul>
          </Collapsible>
        </div>

        <section aria-labelledby="deck-conditions">
          <h2 id="deck-conditions" class="uma-section-title">
            {m.conditions}
          </h2>
          <Trainee ctx={ctx} traineeBox={traineeBox} />
          <div class="deck-conditions">
            <MainOverlap ctx={ctx} />
            <div ref={casesBox}>
              <Collapsible
                look="row"
                plain
                title={cm.title}
                value={state.required.length > 0 ? m.count(state.required.length) : undefined}
                open={finding}
                onOpenChange={setFinding}
              >
                <CasesPanel ctx={ctx} design={design} />
              </Collapsible>
            </div>
            <ExcludedSkills ctx={ctx} />
            <Collapsible look="row" plain title={m.advanced.title}>
              <AdvancedOptions state={state} />
            </Collapsible>
          </div>
        </section>
      </div>
      <SlotDrawer
        ctx={ctx}
        design={design}
        cardId={selected}
        onPick={setSelected}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
