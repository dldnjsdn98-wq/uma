import type { StaminaResult } from '@uma/domain/goal';
import {
  Badge,
  Collapsible,
  HelpIcon,
  Panel,
  ProgressBar,
  Stat,
  StatRow,
  type BadgeTone,
} from '@uma/ui';
import { m } from './messages.ts';
import type { StaminaForm } from './store.ts';

const TONE: Record<StaminaResult['verdict'], BadgeTone> = {
  ample: 'ok',
  avoid: 'accent',
  finish: 'warn',
  short: 'danger',
};
const ICON = { ample: 'success', avoid: 'check', finish: 'warning', short: 'error' } as const;
const BAR_TONE = { ample: 'ok', avoid: 'primary', finish: 'warn', short: 'danger' } as const;

function VerdictBadge({ verdict }: { verdict: StaminaResult['verdict'] }) {
  return (
    <Badge tone={TONE[verdict]} icon={ICON[verdict]}>
      {m.verdict[verdict]}
    </Badge>
  );
}

/**
 * 판정 한 줄: '자세히 조정'을 고치는 동안 상단 바 아래에 붙어 결과가 바뀌는 것을 보여 준다.
 * 위 판정 패널과 같은 내용이라 화면 낭독기에는 숨긴다(누를 것도 두지 않는다).
 */
export function VerdictBar({ result: r }: { result: StaminaResult }) {
  return (
    <div class="stamina-bar" aria-hidden="true" data-testid="stamina-bar">
      <Panel padded={false}>
        <div class="stamina-bar__row">
          <VerdictBadge verdict={r.verdict} />
          <span class="stamina-row">
            <span class="uma-muted">{m.result.margin}</span>
            <span class="uma-strong">{m.result.marginValue(r.marginHp)}</span>
          </span>
        </div>
      </Panel>
    </div>
  );
}

/** 라스트 스퍼트: 최고 속도로 달리는지 */
function spurtText(r: StaminaResult): string {
  if (r.lastSpurt.rate < 0.001) return m.result.spurtNone;
  return r.lastSpurt.maxSpeedRate >= 0.999 ? m.result.spurtMax : m.result.spurtSlow;
}

const spurtHint = (r: StaminaResult) =>
  r.lastSpurt.rate >= 0.001 && r.lastSpurt.maxSpeedRate < 0.999
    ? m.result.spurtRate(r.lastSpurt.maxSpeedRate)
    : undefined;

/** 발동 여부: 대상이 아니면 그렇게, 표본마다 다르면 비율로 */
function flagText({ eligible, rate }: { eligible: boolean; rate: number }): string {
  if (!eligible) return m.result.notEligible;
  if (rate >= 0.999) return m.result.yes;
  return rate <= 0.001 ? m.result.no : m.result.rate(rate);
}

/** 판정 근거(접이식): HP 값과 승부·전력 스퍼트 */
function Basis({ form, result: r }: { form: StaminaForm; result: StaminaResult }) {
  return (
    <Collapsible title={m.section.basis}>
      <div class="stamina-section">
        <StatRow>
          <Stat
            label={m.result.usable}
            value={r.usableHp.toLocaleString('ko-KR')}
            unit="HP"
            hint={m.result.maxHpHint(r.maxHp)}
          />
          <Stat label={m.result.line} value={r.conserveLineHp.toLocaleString('ko-KR')} unit="HP" />
          <Stat
            label={m.result.finishLineHp}
            value={r.finishLineHp.toLocaleString('ko-KR')}
            unit="HP"
          />
        </StatRow>
        <div class="stamina-flags">
          <span class="stamina-row">
            {m.result.duel}
            <HelpIcon label={m.result.duel}>
              {m.result.duelHelp(r.staminaDuel.coefficient, r.staminaDuel.speedBonus)}
            </HelpIcon>
          </span>
          <span class="uma-strong">{flagText(r.staminaDuel)}</span>
          <span class="stamina-row">
            {m.result.full}
            <HelpIcon label={m.result.full}>{m.result.fullHelp}</HelpIcon>
          </span>
          <span class="uma-strong">{flagText(r.fullSpurt)}</span>
        </div>
        <div class="stamina-row stamina-row--spread uma-muted">
          <span>
            {[
              r.wastedRecoveryHp > 0 ? m.result.wasted(r.wastedRecoveryHp) : null,
              form.positionKeep === 'expected'
                ? m.result.pk(r.positionAdjustments, r.secureLeads)
                : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
          <span class="stamina-row">
            {m.result.source}
            <HelpIcon label={m.result.source}>{m.result.sourceHelp}</HelpIcon>
          </span>
        </div>
      </div>
    </Collapsible>
  );
}

/** 판정: 결론과 가장 중요한 두 값만 보이고 나머지는 '판정 근거'에 접는다 */
export function ResultPanel({ form, result: r }: { form: StaminaForm; result: StaminaResult }) {
  return (
    <Panel>
      <div class="stamina-section" data-testid="stamina-result">
        <div class="stamina-row">
          <h2 class="uma-section-title">{m.section.result}</h2>
          <span data-testid="stamina-verdict">
            <VerdictBadge verdict={r.verdict} />
          </span>
          <span class="uma-muted">{m.verdictLine[r.verdict]}</span>
        </div>
        <div class="stamina-verdict">
          <StatRow>
            <Stat
              label={m.result.margin}
              value={m.result.marginValue(r.marginHp)}
              hint={m.result.safety(r.safety)}
              accent
            />
            <Stat
              label={m.result.spurt}
              value={<span data-testid="stamina-spurt">{spurtText(r)}</span>}
              hint={spurtHint(r)}
            />
          </StatRow>
          <ProgressBar
            value={r.reachPct}
            max={120}
            tone={BAR_TONE[r.verdict]}
            label={
              <span class="stamina-row">
                {m.result.reach}
                <HelpIcon label={m.result.reach}>{m.result.reachHelp}</HelpIcon>
              </span>
            }
            valueText={`${r.reachPct}%`}
            markers={[
              { value: r.finishLinePct, label: m.result.finishLine },
              { value: 100, label: m.result.conserveLine },
            ]}
          />
        </div>
        <Basis form={form} result={r} />
      </div>
    </Panel>
  );
}
