import { FACTOR_TONE, type FactorTone } from '@uma/schema/factors';
import type {
  ClassifiedFactor,
  FactorRowStatus,
  FactorStatus,
  GoalScore,
  ScorePart,
} from '@uma/domain/factors';
import { FACTOR_ROW_STATUS_LABELS, describeRowReason } from '@uma/domain/factors';
import { Badge, Chip, ProgressBar, type FactorColor } from '@uma/ui';
import { m } from './messages.ts';

/** 인자 색 → ui Chip 색(이 표 하나에서만 바꾼다) */
const CHIP_COLOR: Record<FactorTone, FactorColor> = {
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

/** 비교표 칸에 붙이는 판정 표시. 유효는 표시하지 않는다(뜻은 표 위의 범례 한 줄) */
const STATUS_MARK: Record<FactorRowStatus, string> = { valid: '', mismatch: '×', pending: '?' };

/**
 * 비교표 칸: 별 + 표시. 소리로는 표시의 뜻을 읽는다.
 * 별 수를 모르거나 엇갈리면 0성처럼 보이지 않게 판정과 관계없이 ?를 붙인다. status가 없으면 판정은 표시하지 않는다.
 */
export function StarCell({ stars, status }: { stars: number | null; status?: FactorRowStatus }) {
  const mark = stars == null ? '?' : status && STATUS_MARK[status];
  return (
    <span class="factors-nowrap">
      {starText(stars)}
      {mark && (
        <>
          <span class="factors-mark uma-strong" aria-hidden="true">
            {mark}
          </span>
          <span class="uma-visually-hidden">
            {stars == null ? m.starsUnsure : FACTOR_ROW_STATUS_LABELS[status!]}
          </span>
        </>
      )}
    </span>
  );
}

/** 인자 칩: 인자 색 + 이름 + 별. 금지·비유효·확인 필요는 배지. origin은 출처 배지(개체 화면만) */
export function FactorChip({
  row,
  origin,
  onClick,
}: {
  row: ClassifiedFactor;
  origin?: string;
  onClick?: () => void;
}) {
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
      {origin && <Badge>{origin}</Badge>}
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
    <div class={`factors-score${compact ? ' factors-score--tip' : ''}`}>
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
