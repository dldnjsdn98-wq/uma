import type { RefObject } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { listedCards } from '@uma/feature-collection/selectors';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Collapsible,
  HelpIcon,
  Picker,
  Segmented,
  Stat,
  StatRow,
  Switch,
  type PickerOption,
} from '@uma/ui';
import { save } from './actions.ts';
import { AdvancedOptions } from './AdvancedOptions.tsx';
import { DeckTree } from './DeckTree.tsx';
import { m } from './messages.ts';
import type { Design, DesignContext } from './model.ts';
import { traineeId } from './model.ts';
import { ExtraCards, MissingSkills, RequiredSkills } from './SkillLines.tsx';
import { SlotDrawer } from './SlotDrawer.tsx';

/** 설계 조건: 인자작 대상, 가계도 계획, 성능 기준, 수완가 */
function Conditions({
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
    [data, ctx.includeUpcoming, ctx.today],
  );

  return (
    <div class="deck-row">
      <div class="deck-grow" ref={traineeBox}>
        <Picker
          label={m.trainee.label}
          placeholder={m.trainee.placeholder}
          mode="popover"
          limit={30}
          options={traineeOptions}
          value={traineeId(state)}
          onChange={(v) => void save({ trainee: v, plan: null })}
        />
      </div>
      {state.plan && (
        <span class="deck-row">
          <Badge tone="accent" icon="tree">
            {m.trainee.plan}
          </Badge>
          <HelpIcon>{m.trainee.planHelp}</HelpIcon>
          <Button size="sm" variant="ghost" onClick={() => void save({ plan: null })}>
            {m.trainee.clearPlan}
          </Button>
        </span>
      )}
      <span class="deck-row">
        <Segmented
          label={m.basis.label}
          items={[
            { value: 'mine', label: m.basis.mine },
            { value: 'max', label: m.basis.max },
          ]}
          value={state.basis}
          onChange={(basis) => void save({ basis })}
        />
        <HelpIcon>{m.basis.help}</HelpIcon>
      </span>
      <span class="deck-row">
        <Switch
          checked={state.shrewd}
          onChange={(shrewd) => void save({ shrewd })}
          label={m.shrewd.label}
        />
        <HelpIcon>{m.shrewd.help}</HelpIcon>
      </span>
    </div>
  );
}

/** 목표 핵심 스킬 확보율, 필수 확보 수, 덱 점수 */
function Summary({ design }: { design: Design }) {
  const requiredTotal = design.required.length;
  return (
    <StatRow>
      <Stat
        label={m.stat.coverage}
        value={m.pct(design.coverage.ratio)}
        hint={
          <span class="deck-row">
            {m.coverageValue(design.coverage.covered, design.coverage.targets.length)}
            {design.guide && (
              <Badge
                tone="accent"
                icon="map"
                title={m.guideTitle(design.guide.guideKey, design.guide.prioritySource)}
              >
                {m.guideBasis}
              </Badge>
            )}
          </span>
        }
        help={design.guide ? m.stat.guideHelp : m.stat.coverageHelp}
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

/** 인자작 덱: 조건을 정하면 추천 덱과 못 얻는 스킬을 보여 준다. 카드를 누르면 상세가 열린다 */
export function FactorTab({ ctx, design }: { ctx: DesignContext; design: Design }) {
  const { data, state } = ctx;
  const [selected, setSelected] = useState<string | null>(null);
  const traineeBox = useRef<HTMLDivElement>(null);
  const focusTrainee = () => traineeBox.current?.querySelector('input')?.focus();

  return (
    <div class="deck-stack">
      <Conditions ctx={ctx} traineeBox={traineeBox} />
      <Summary design={design} />
      <DeckTree
        ctx={ctx}
        design={design}
        selected={selected}
        onPick={setSelected}
        onPickTrainee={focusTrainee}
      />
      <RequiredSkills data={data} design={design} onPick={setSelected} />
      <MissingSkills data={data} design={design} onPick={setSelected} />
      <Collapsible title={m.extra.title}>
        <ExtraCards data={data} design={design} onPick={setSelected} />
      </Collapsible>
      <Collapsible title={m.advanced.title}>
        <AdvancedOptions state={state} />
      </Collapsible>
      <SlotDrawer ctx={ctx} design={design} cardId={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
