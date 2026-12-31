import { latestTurn, STAT_KEYS } from '@uma/domain/training';
import { CourseRail, Panel, Stat, StatRow } from '@uma/ui';
import { m } from './messages.ts';
import { fmtNum } from './model.ts';
import { carriedNow } from './overlay-state.ts';
import { ptSpent, state } from './state.ts';

/** 패널이 가려 앞 턴에서 이어 온 값(D350) */
const old = (carried?: boolean) => (carried ? { hint: m.carried.label } : {});

/** 지금 턴의 스탯·스킬 Pt·의욕과 육성 진행 막대(진행 탭 맨 위). 아직 읽은 턴이 없으면 숨긴다 */
export function TurnStats() {
  const t = latestTurn(state.value);
  if (!t) return null;
  const carried = carriedNow.value;
  return (
    <Panel class="training-head">
      <StatRow>
        {STAT_KEYS.map((k, i) => (
          <Stat
            key={k}
            label={m.stats[i]!}
            value={fmtNum(t.stats[i])}
            {...old(carried?.stats[i])}
          />
        ))}
        <Stat
          label={m.skillPt}
          value={fmtNum(t.skillPt)}
          unit="Pt"
          accent
          {...(ptSpent.value ? { hint: m.carried.spent } : old(carried?.skillPt))}
        />
        <Stat label="의욕" value={t.mood ? m.mood[t.mood] : '—'} />
      </StatRow>
      <CourseRail
        label={m.timeline.chart}
        length={75}
        start={0}
        step={24}
        format={(v) => (v >= 72 ? m.years[3] : (m.years[Math.floor(v / 24)] ?? ''))}
        {...(t.turn > 0 ? { current: t.turn } : {})}
      />
    </Panel>
  );
}
