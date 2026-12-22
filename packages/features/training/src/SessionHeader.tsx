import { latestTurn, STAT_KEYS } from '@uma/domain/training';
import { Badge, CourseRail, IconButton, Panel, Stat, StatRow } from '@uma/ui';
import { DeckSkillRow } from './DeckSkills.tsx';
import { m } from './messages.ts';
import { fmtNum, turnLabel } from './model.ts';
import { state } from './state.ts';

/** 세션 머리: 덱 줄, 지금 턴의 스탯·스킬 Pt·의욕, 육성 진행 막대 */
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
      {/* 아직 읽은 턴이 없으면 빈 칸(—)만 늘어서므로 숨긴다(B4) */}
      {t && (
        <>
          <StatRow>
            <Stat
              label={m.turn}
              value={turnLabel(t.turn) ?? '—'}
              hint={t.turnsLeft != null ? `${m.turnsLeft} ${t.turnsLeft}` : undefined}
            />
            {STAT_KEYS.map((k, i) => (
              <Stat key={k} label={m.stats[i]!} value={fmtNum(t.stats[i])} />
            ))}
            <Stat label={m.skillPt} value={fmtNum(t.skillPt)} unit="Pt" accent />
            <Stat label="의욕" value={t.mood ? m.mood[t.mood] : '—'} />
          </StatRow>
          <CourseRail
            label={m.timeline.chart}
            length={75}
            start={0}
            step={24}
            format={(v) => (v >= 72 ? m.years[3] : (m.years[Math.floor(v / 24)] ?? ''))}
            current={t.turn}
          />
        </>
      )}
    </Panel>
  );
}
