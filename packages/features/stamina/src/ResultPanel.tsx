import type { StaminaResult } from '@uma/domain/goal';
import {
  Badge,
  HelpIcon,
  Panel,
  ProgressBar,
  Stat,
  StatRow,
  Switch,
  type BadgeTone,
} from '@uma/ui';
import type { PanelArgs } from './InputPanels.tsx';
import { m } from './messages.ts';

const TONE: Record<StaminaResult['verdict'], BadgeTone> = {
  ample: 'ok',
  avoid: 'accent',
  finish: 'warn',
  short: 'danger',
};
const ICON = { ample: 'success', avoid: 'check', finish: 'warning', short: 'error' } as const;
const BAR_TONE = { ample: 'ok', avoid: 'primary', finish: 'warn', short: 'danger' } as const;

/** 라스트 스퍼트·스태미나 승부·전력 스퍼트 */
function SpurtFlags({ result: r }: { result: StaminaResult }) {
  const spurt =
    r.lastSpurt.rate < 0.001
      ? m.result.spurtNone
      : r.lastSpurt.maxSpeedRate >= 0.999
        ? m.result.spurtMax
        : m.result.spurtSlow(r.lastSpurt.maxSpeedRate);
  const flag = (eligible: boolean, rate: number) =>
    !eligible
      ? m.result.notEligible
      : rate >= 0.999
        ? m.result.yes
        : rate <= 0.001
          ? m.result.no
          : m.result.rate(rate);
  return (
    <div class="stamina-flags">
      <span>{m.result.spurt}</span>
      <span class="uma-strong" data-testid="stamina-spurt">
        {spurt}
      </span>
      <span class="stamina-row">
        {m.result.duel}
        <HelpIcon label={m.result.duel}>
          {m.result.duelHelp(r.staminaDuel.coefficient, r.staminaDuel.speedBonus)}
        </HelpIcon>
      </span>
      <span class="uma-strong">{flag(r.staminaDuel.eligible, r.staminaDuel.rate)}</span>
      <span class="stamina-row">
        {m.result.full}
        <HelpIcon label={m.result.full}>{m.result.fullHelp}</HelpIcon>
      </span>
      <span class="uma-strong">{flag(r.fullSpurt.eligible, r.fullSpurt.rate)}</span>
    </div>
  );
}

/** 온존 계산 결과 */
export function ResultPanel({ form, result: r, save }: PanelArgs & { result: StaminaResult }) {
  return (
    <Panel>
      <div class="stamina-section" data-testid="stamina-result">
        <div class="stamina-row stamina-row--spread">
          <h2 class="uma-section-title">{m.section.result}</h2>
          <span data-testid="stamina-verdict">
            <Badge tone={TONE[r.verdict]} icon={ICON[r.verdict]}>
              {m.verdict[r.verdict]}
            </Badge>
          </span>
        </div>
        <span class="uma-muted">{m.verdictLine[r.verdict]}</span>
        <StatRow>
          <Stat
            label={m.result.margin}
            value={m.result.marginValue(r.marginHp)}
            hint={m.result.safety(r.safety)}
            accent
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
        <SpurtFlags result={r} />
        <div class="stamina-row stamina-row--spread">
          <span class="stamina-row">
            <Switch
              checked={form.mode === 'extreme'}
              label={m.random.extreme}
              onChange={(on) => save((f) => ({ ...f, mode: on ? 'extreme' : 'normal' }))}
            />
            <HelpIcon label={m.random.extreme}>{m.random.extremeHelp}</HelpIcon>
          </span>
          <span class="stamina-row uma-muted">
            {m.result.source}
            <HelpIcon label={m.result.source}>{m.result.sourceHelp}</HelpIcon>
          </span>
        </div>
        {(r.wastedRecoveryHp > 0 || form.positionKeep === 'expected') && (
          <span class="uma-muted">
            {[
              r.wastedRecoveryHp > 0 ? m.result.wasted(r.wastedRecoveryHp) : null,
              form.positionKeep === 'expected'
                ? m.result.pk(r.positionAdjustments, r.secureLeads)
                : null,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
        )}
      </div>
    </Panel>
  );
}
