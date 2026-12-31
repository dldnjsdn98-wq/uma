import { assetUrl } from '@uma/assets';
import type { CardView } from '@uma/data';
import { ASSET_BASE } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { Badge, ImageCard } from '@uma/ui';
import type { PlannerCtx } from './context.ts';
import { apt, m } from './messages.ts';

/** 누구를 어떤 조건으로 설계하는지: 주자, 대회, 남길 적인자 */
export function RunnerSummary({
  ctx,
  runner,
  profile,
}: {
  ctx: PlannerCtx;
  runner: CardView;
  profile: GoalProfile | null;
}) {
  const { race, output, requiredError } = ctx.inputs;
  // 대회를 직접 고쳤으면 목표의 이름을 붙이지 않는다
  const name = !ctx.state.settings.race && profile?.race.name;
  const course = `${m.surfaces[race.surface]} ${race.distance}m ${m.paces[race.pace]}`;
  return (
    <div class="pln-section">
      <div class="pln-runner">
        <ImageCard
          size={48}
          src={assetUrl('cards', runner.id, 48, ASSET_BASE)}
          alt=""
          owned={ctx.isOwned(runner.id)}
        />
        <div class="pln-runner__text">
          <strong>{runner.display.label}</strong>
          <span class="uma-muted">
            {m.summary.race([name, course].filter(Boolean).join(', '), apt(output))}
          </span>
        </div>
      </div>
      {requiredError && (
        <span>
          <Badge tone="danger" icon="warning">
            {m.failure(requiredError)}
          </Badge>
        </span>
      )}
    </div>
  );
}
