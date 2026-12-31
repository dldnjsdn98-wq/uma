import type { EventPick } from '@uma/domain/deck';
import { Badge } from '@uma/ui';
import { skillName } from '../labels.ts';
import type { DesignContext } from '../model.ts';
import { cm } from './messages.ts';

/** 이벤트에서 고를 선택지 한 줄 */
export function PickLine({ data, pick }: { data: DesignContext['data']; pick: EventPick }) {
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
