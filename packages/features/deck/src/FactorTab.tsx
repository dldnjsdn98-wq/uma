import type { RefObject } from 'preact';
import type { TargetSkill } from '@uma/domain/deck';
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
  Picker,
  Stat,
  StatRow,
  type PickerOption,
} from '@uma/ui';
import { save } from './actions.ts';
import { AdvancedOptions } from './AdvancedOptions.tsx';
import { CasesPanel } from './cases/CasesPanel.tsx';
import { cm } from './cases/messages.ts';
import { DeckCards } from './DeckCards.tsx';
import { ChosenDeck, DeckOptions } from './DeckOptions.tsx';
import { DeckSkills } from './DeckSkills.tsx';
import { DeckTree } from './DeckTree.tsx';
import { MainOverlap } from './MainOverlap.tsx';
import { skipsMain } from './main-skills.ts';
import { m } from './messages.ts';
import type { Design, DesignContext } from './model.ts';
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
      <div ref={traineeBox}>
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

/** 목표 핵심 스킬 확보율, 필수 확보 수, 덱 점수 */
function Summary({ data, design }: { data: DesignContext['data']; design: Design }) {
  const { guide } = design;
  // 못 찾아도 내부 키는 보이지 않는다
  const guideName = data.guides.find((g) => g.key === guide?.guideKey)?.title ?? m.guideFallback;
  const requiredTotal = design.required.length;
  const { targets } = design.coverage;
  const listed = targets.filter((t) => t.guide);
  const isCovered = (t: TargetSkill) => t.status === 'deck' || t.status === 'body';
  return (
    <StatRow>
      <Stat
        label={m.stat.coverage}
        value={m.pct(design.coverage.ratio)}
        hint={
          <span class="deck-row">
            {m.coverageValue(design.coverage.covered, design.coverage.targets.length)}
            {guide && (
              <Badge tone="accent" icon="map">
                {m.guideCount(listed.filter(isCovered).length, listed.length)}
              </Badge>
            )}
          </span>
        }
        help={
          guide
            ? m.stat.guideHelp(guideName, guide.prioritySource, listed.length < targets.length)
            : m.stat.coverageHelp
        }
        accent
      />
      {requiredTotal > 0 && (
        <Stat
          label={m.stat.required}
          value={m.coverageValue(design.requiredCovered, requiredTotal)}
        />
      )}
      <Stat label={m.stat.deck} value={m.n0(design.total)} help={m.stat.deckHelp} />
    </StatRow>
  );
}

/** 인자작 덱: 조건을 정하면 추천 덱 6장을 먼저 보여 준다. 스킬은 카드를 누르거나 펼쳐서 본다 */
export function FactorTab({
  ctx,
  design,
  best = design,
  others = [],
  lost = null,
  retryEvents = null,
}: Pick<ShownDesign, 'ctx' | 'design'> & Partial<ShownDesign>) {
  const { data, state } = ctx;
  const missing = missingTargets(design);
  const nothingLeft =
    skipsMain(state) && !design.coverage.targets.length && !design.slots.some(Boolean);
  const [selected, setSelected] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  // 다른 기능이 스킬을 넘기면(deck.wantSkills) 카드 찾기를 펼친다
  const asked = openCases.value;
  useEffect(() => {
    if (!asked) return;
    setFinding(true);
    openCases.value = false;
  }, [asked]);
  const traineeBox = useRef<HTMLDivElement>(null);
  const focusTrainee = () => traineeBox.current?.querySelector('input')?.focus();

  return (
    <div class="deck-stack">
      <Trainee ctx={ctx} traineeBox={traineeBox} />
      <Collapsible title={cm.title(state.required.length)} open={finding} onOpenChange={setFinding}>
        <CasesPanel ctx={ctx} design={design} />
      </Collapsible>
      <MainOverlap ctx={ctx} />
      <ChosenDeck ctx={ctx} design={design} best={best} lost={lost} />
      {nothingLeft ? (
        <p role="status">{m.overlap.nothingLeft}</p>
      ) : (
        <>
          <Summary data={data} design={design} />
          <DeckCards ctx={ctx} design={design} selected={selected} onPick={setSelected} />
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
      <DeckOptions ctx={ctx} design={design} best={best} others={others} onPick={setSelected} />
      <RequiredSkills ctx={ctx} design={design} onPick={setSelected} />
      <ExcludedSkills ctx={ctx} />
      <Collapsible title={m.options.got(design.coverage.covered)}>
        <DeckSkills ctx={ctx} design={design} onPick={setSelected} />
      </Collapsible>
      <Collapsible title={m.tree.title}>
        <DeckTree
          ctx={ctx}
          design={design}
          selected={selected}
          onPick={setSelected}
          onPickTrainee={focusTrainee}
        />
      </Collapsible>
      <Collapsible title={m.missing.count(missing.length)}>
        <MissingSkills data={data} targets={missing} onPick={setSelected} />
      </Collapsible>
      <Collapsible title={m.extra.title}>
        <ExtraCards data={data} design={design} onPick={setSelected} />
      </Collapsible>
      <Collapsible title={m.advanced.title}>
        <AdvancedOptions state={state} />
      </Collapsible>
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
