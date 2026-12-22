import { latestTurn } from '@uma/domain/training';
import { Badge, IconButton, Panel } from '@uma/ui';
import { DeckSkillRow } from './DeckSkills.tsx';
import { m } from './messages.ts';
import { turnLabel } from './model.ts';
import { state } from './state.ts';

/** 세션 머리: 덱 줄과 지금 턴 한 줄. 스탯은 진행 탭(`TurnStats`)에 있다(B4: 선택지·힌트가 첫 화면에 보이게) */
export function SessionHeader({ onEditDeck }: { onEditDeck: () => void }) {
  const s = state.value;
  const t = latestTurn(s);
  return (
    <Panel class="training-head">
      <div class="training-head__deck">
        {/* 덱 줄(TRN-09): 칸을 누르면 그 카드·인자의 스킬. 덱 고치기는 옆 단추 */}
        <DeckSkillRow />
        <IconButton icon="deck" size="sm" label={m.deck.edit} onClick={onEditDeck} />
        {s.ended && <Badge tone="neutral">{m.records.ended}</Badge>}
      </div>
      {t && (
        <div class="training-bar">
          <strong>{turnLabel(t.turn) ?? '—'}</strong>
          {t.turnsLeft != null && (
            <span class="uma-muted">
              {m.turnsLeft} {t.turnsLeft}
            </span>
          )}
        </div>
      )}
    </Panel>
  );
}
