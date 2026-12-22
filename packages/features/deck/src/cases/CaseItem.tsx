import { assetUrl } from '@uma/assets';
import type { CaseSlot, DeckCase, EventPick } from '@uma/domain/deck';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Collapsible, HelpIcon, ImageCard } from '@uma/ui';
import { skillName, supportLabel } from '../labels.ts';
import { Legend, type LegendItem } from '../Legend.tsx';
import { m } from '../messages.ts';
import type { Design, DesignContext } from '../model.ts';
import { cm } from './messages.ts';
import { canApply } from './model.ts';

type Data = DesignContext['data'];
/** 제목에 이름을 적는 포기 스킬 수 */
const NAMES = 4;
const WARN = { tone: 'warn', icon: 'warning' } as const;

function caseTitle(data: Data, c: DeckCase, partial: boolean): string {
  if (c.givenUp.length === 0) return partial ? cm.allReachable : cm.all;
  const names = c.givenUp.slice(0, NAMES).map((id) => skillName(data, id));
  const rest = c.givenUp.length - names.length;
  return cm.giveUp(rest > 0 ? `${names.join(', ')} ${cm.giveUpMore(rest)}` : names.join(', '));
}

/** 이벤트에서 고를 선택지 한 줄 */
function PickLine({ data, pick }: { data: Data; pick: EventPick }) {
  return (
    <li class="deck-case__pick">
      <span class="uma-muted">
        {pick.eventName}
        {/* 이름에 ①②③이 있으면 단계가 두 번 보이지 않게 한다 */}
        {pick.step !== null && !/[①-⑨]/.test(pick.eventName) && ` (${pick.step})`}
      </span>
      <span class="deck-row">
        {pick.kind === 'choice' ? (
          <span class="uma-strong">
            {pick.choiceIndex + 1}. {pick.label}
          </span>
        ) : (
          <Badge>{pick.label ?? cm.auto}</Badge>
        )}
        {pick.skills.map((s) => (
          <span key={s.skillId}>
            {skillName(data, s.skillId)}
            {s.hintLv !== null && ` ${cm.level(s.hintLv)}`}
            {s.conditional && ` (${s.when ?? cm.conditional})`}
          </span>
        ))}
        {pick.skills.length === 0 && <Badge icon="info">{cm.chainKeep}</Badge>}
        {pick.mayEndChain && (
          <Badge tone="warn" icon="warning">
            {cm.mayEnd}
          </Badge>
        )}
      </span>
    </li>
  );
}

/** 카드 한 장: 얻는 스킬, 고를 선택지, 바꿔 쓸 카드 */
function CardRow({ data, design, slot }: { data: Data; design: Design; slot: CaseSlot }) {
  const { cardId, option } = slot;
  const fromEvents = new Set(option.picks.flatMap((p) => p.skills.map((s) => s.skillId)));
  const unknown = new Set(option.unconfirmed);
  const hints = option.skills.filter((id) => !fromEvents.has(id) && !unknown.has(id));
  const candidate = design.candidates.find((c) => c.id === cardId);
  // 성능은 고르는 기준이 아니라 참고 값이다
  const training = (slot.rental ? candidate?.rentalPerf : candidate?.perf)?.training ?? null;
  return (
    <li class="deck-case__card">
      <ImageCard
        src={assetUrl('supports', cardId, 48, ASSET_BASE)}
        alt={supportLabel(data, cardId)}
        size={48}
        owned={slot.owned || slot.rental}
      />
      <div class="deck-section">
        <span class="deck-row">
          <span class="uma-strong">{supportLabel(data, cardId)}</span>
          {slot.rental && <Badge tone="accent">{m.slot.rental}</Badge>}
          {!slot.owned && <Badge>{m.slot.unowned}</Badge>}
          {training !== null && <span class="uma-muted">{cm.training(m.n0(training))}</span>}
        </span>
        {hints.length > 0 && (
          <span>
            <span class="uma-muted">{cm.hint}</span>{' '}
            {hints.map((id) => skillName(data, id)).join(', ')}
          </span>
        )}
        {option.picks.length > 0 && (
          <ul class="deck-case__picks">
            {option.picks.map((p) => (
              <PickLine key={`${p.eventId}-${p.choiceIndex}`} data={data} pick={p} />
            ))}
          </ul>
        )}
        {unknown.size > 0 && (
          <span class="deck-row">
            <Badge icon="info">{cm.unconfirmed}</Badge>
            {option.unconfirmed.map((id) => skillName(data, id)).join(', ')}
          </span>
        )}
        {slot.alternatives.length > 0 && (
          <Collapsible title={`${cm.swap} ${slot.alternatives.length}`}>
            <ul class="deck-lines">
              {slot.alternatives.map((a) => (
                <li key={a.cardId} class="deck-line">
                  {supportLabel(data, a.cardId)}
                  {!a.owned && <Badge>{m.slot.unowned}</Badge>}
                </li>
              ))}
            </ul>
          </Collapsible>
        )}
      </div>
    </li>
  );
}

/** 경우 하나: 포기하는 스킬이 제목, 펼치면 카드와 고를 선택지 */
export function CaseItem({
  data,
  design,
  item,
  partial,
  open,
  onOpenChange,
  onApply,
}: {
  data: Data;
  design: Design;
  item: DeckCase;
  /** 고른 스킬 중 어떤 경우에도 못 얻는 것이 있음 */
  partial: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: () => void;
}) {
  const spare = 6 - item.slots.length;
  const options = item.slots.map((s) => s.option);
  const notes: LegendItem[] = [];
  if (options.some((o) => o.picks.some((p) => p.mayEndChain)))
    notes.push({ ...WARN, label: cm.mayEnd, help: cm.mayEndHelp });
  if (options.some((o) => o.unconfirmed.length > 0))
    notes.push({ icon: 'info', label: cm.unconfirmed, help: cm.unconfirmedHelp });
  return (
    <Collapsible title={caseTitle(data, item, partial)} open={open} onOpenChange={onOpenChange}>
      <div class="deck-stack">
        <Legend items={notes} />
        <ul class="deck-case">
          {item.slots.map((s) => (
            <CardRow key={s.cardId} data={data} design={design} slot={s} />
          ))}
        </ul>
      </div>
      <div class="deck-row">
        {canApply(item) ? (
          <Button size="sm" variant="primary" icon="check" onClick={onApply}>
            {cm.apply}
          </Button>
        ) : (
          <Legend items={[{ ...WARN, label: cm.cannotApply, help: cm.cannotApplyHelp }]} />
        )}
        {spare > 0 && (
          <span class="deck-row uma-muted">
            {cm.spare(spare)}
            <HelpIcon>{cm.spareHelp}</HelpIcon>
          </span>
        )}
      </div>
    </Collapsible>
  );
}
