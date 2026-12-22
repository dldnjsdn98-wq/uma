import { assetUrl } from '@uma/assets';
import type { CardView } from '@uma/data';
import { ASSET_BASE } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { Badge, ImageCard, Segmented } from '@uma/ui';
import { setSettings } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { apt, m } from './messages.ts';
import type { PlannerSettings } from './store.ts';

/** 설계 조건 요약: 주자, 대회, 남길 적인자, 목적 */
export function RunnerSummary({
  ctx,
  runner,
  profile,
}: {
  ctx: PlannerCtx;
  runner: CardView;
  profile: GoalProfile | null;
}) {
  const { race } = ctx.inputs;
  return (
    <div class="pln-row">
      <ImageCard
        size={48}
        src={assetUrl('cards', runner.id, 48, ASSET_BASE)}
        alt={runner.display.label}
        owned={ctx.isOwned(runner.id)}
      />
      <div class="pln-section">
        <strong>{runner.display.label}</strong>
        <span class="pln-row">
          <Badge tone="neutral">
            {m.surfaces[race.surface]} {race.distance}m {m.paces[race.pace]}
          </Badge>
          <Badge tone="neutral">
            {m.summary.output} {apt(ctx.inputs.output)} 3★
          </Badge>
          {profile && !ctx.state.settings.race && <Badge tone="accent">{profile.race.name}</Badge>}
          {ctx.inputs.requiredError && (
            <Badge tone="danger" icon="warning">
              {m.failure(ctx.inputs.requiredError)}
            </Badge>
          )}
        </span>
      </div>
      <div class="pln-row pln-row--end">
        <Segmented
          label={m.summary.preset}
          value={ctx.state.settings.preset}
          onChange={(v) => void setSettings({ preset: v as PlannerSettings['preset'] })}
          items={(['affinity', 'skill', 'balanced', 'custom'] as const).map((v) => ({
            value: v,
            label: m.presets[v],
          }))}
        />
      </div>
    </div>
  );
}
