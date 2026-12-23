import type { FactorIndividual } from '@uma/schema/factors';
import { Button, Panel } from '@uma/ui';
import { raisings } from '../state.ts';
import { loadOriginData, originData, originDataFailed } from './data.ts';
import { om } from './messages.ts';
import { RaisingDialog } from './RaisingDialog.tsx';
import type { Origins } from './use-origins.ts';

/** 개체를 키운 정보 요약과 고치기(FAC-12) */
export function RaisingPanel({
  individual,
  origins: { raising, parents },
  editing,
  setEditing,
}: {
  individual: FactorIndividual;
  origins: Origins;
  /** 고치기 창이 열렸는지(겹침 표에서도 연다) */
  editing: boolean;
  setEditing: (open: boolean) => void;
}) {
  const data = originData.value;
  const lines: [string, string][] = [];
  if (raising && data) {
    const scenario = data.scenarios.find((s) => s.id === raising.scenario);
    const trainee = raising.trainee ? data.view.card(raising.trainee) : undefined;
    const supports = raising.supports.filter((s) => s !== null).length;
    lines.push(
      [om.scenario, raising.scenario ? (scenario?.nameKo ?? raising.scenario) : om.none],
      [om.trainee, raising.trainee ? (trainee?.display.label ?? om.unknownCard) : om.none],
      [om.supports, om.filled(supports, raising.supports.length)],
      [om.parents, parents.map((p) => p.name).join(', ') || om.none],
    );
  }
  return (
    <Panel>
      <div class="factors-stack">
        <div class="factors-row factors-row--spread">
          <strong>{om.raising}</strong>
          {originDataFailed.value ? (
            <Button size="sm" onClick={() => void loadOriginData()}>
              {om.retry}
            </Button>
          ) : (
            <Button
              size="sm"
              icon={raising ? undefined : 'plus'}
              disabled={!data || !raisings.value}
              onClick={() => setEditing(true)}
            >
              {raising ? om.edit : om.add}
            </Button>
          )}
        </div>
        {originDataFailed.value && <span class="uma-muted">{om.loadFailed}</span>}
        {lines.length > 0 && (
          <dl class="factors-raising">
            {lines.map(([k, v]) => (
              <div key={k}>
                <dt class="uma-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {raising && raising.hintSkillIds.length > 0 && (
          <span class="uma-muted">{om.hints(raising.hintSkillIds.length)}</span>
        )}
      </div>
      {editing && data && (
        <RaisingDialog
          individual={individual}
          raising={raising}
          data={data}
          onClose={() => setEditing(false)}
        />
      )}
    </Panel>
  );
}
