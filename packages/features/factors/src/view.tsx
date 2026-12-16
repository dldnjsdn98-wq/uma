import { FACTOR_TONE, type FactorTone } from '@uma/schema/factors';
import type { ClassifiedFactor, FactorStatus, GoalScore, ScorePart } from '@uma/domain/factors';
import { APTITUDE_GROUPS, describeRowReason } from '@uma/domain/factors';
import { Badge, Chip, ProgressBar, type FactorColor } from '@uma/ui';
import { m } from './messages.ts';

/** 인자 색 → ui Chip 색(이 표 하나에서만 바꾼다) */
export const CHIP_COLOR: Record<FactorTone, FactorColor> = {
  stat: 'blue',
  aptitude: 'red',
  unique: 'green',
  skill: 'white',
};

export const STATUS_TONE: Record<FactorStatus, 'ok' | 'warn' | 'danger'> = {
  pass: 'ok',
  pending: 'warn',
  fail: 'danger',
};
/** 판정 배지 아이콘(색과 글자만으로 구분하지 않는다, 05 5.1장) */
export const STATUS_ICON: Record<FactorStatus, 'success' | 'warning' | 'error'> = {
  pass: 'success',
  pending: 'warning',
  fail: 'error',
};

export const starText = (stars: number | null) =>
  stars == null ? '☆☆☆' : '★'.repeat(stars) + '☆'.repeat(3 - stars);

/** 인자 칩: 인자 색 + 이름 + 별. 금지·비유효·확인 필요는 배지 */
export function FactorChip({ row, onClick }: { row: ClassifiedFactor; onClick?: () => void }) {
  const tone = FACTOR_TONE[row.category];
  const banned = row.courseFit?.banned === true;
  const invalid = !banned && tone !== 'stat' && tone !== 'unique' && row.courseFit?.valid === false;
  const unsure = !row.reviewed || row.stars == null || row.conflict;
  return (
    <span class="factors-chip">
      <Chip factor={CHIP_COLOR[tone]} onClick={onClick} title={describeRowReason(row.reason)}>
        <span class="factors-chip__name">{row.name || '—'}</span>
        <span class="factors-chip__stars" aria-label={`${row.stars ?? '?'}성`}>
          {starText(row.stars)}
        </span>
      </Chip>
      {banned && <Badge tone="danger">{m.factors.banned}</Badge>}
      {invalid && <Badge tone="warn">{m.factors.invalid}</Badge>}
      {unsure && !banned && !invalid && (
        <Badge tone="neutral" title={m.factors.unchecked}>
          ?
        </Badge>
      )}
    </span>
  );
}

const PARTS: ScorePart[] = ['skills', 'aptitude', 'stats', 'unique'];
const GROUP_LABEL = { ground: '마장', distance: '거리', style: '각질' } as const;

/** 목표 점수 분야별 막대 */
export function ScoreBreakdown({ score, compact }: { score: GoalScore; compact?: boolean }) {
  return (
    <div class="factors-score">
      {PARTS.map((p) => (
        <ProgressBar
          key={p}
          value={score.parts[p].points}
          max={score.parts[p].max}
          label={p === 'stats' && score.statSource === 'guide' ? m.statsFromGuide : m.scoreParts[p]}
          valueText={`${Math.round(score.parts[p].points)}/${score.parts[p].max}`}
        />
      ))}
      {!compact && score.missingAptitudes.length > 0 && (
        <div class="factors-row">
          {score.missingAptitudes.map((g) => (
            <Badge key={g} tone="warn">
              {GROUP_LABEL[g]} {m.missingAptitude}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export const aptitudeNames = APTITUDE_GROUPS;
