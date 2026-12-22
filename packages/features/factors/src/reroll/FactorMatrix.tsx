import { useMemo } from 'preact/hooks';
import type { FactorReroll } from '@uma/schema/factors';
import {
  NO_GOAL_CONTEXT,
  compareIndividuals,
  evaluateIndividual,
  type CompareRow,
  type FactorCatalog,
} from '@uma/domain/factors';
import { Table, type Column } from '@uma/ui';
import { m } from '../messages.ts';
import { starText } from '../view.tsx';
import { rm } from './messages.ts';

const NO_CRITERIA = { minSkills: 0, minHidden: 0, required: [] };

/** 인자 × 회차 별 수(FAC-09의 나란히 비교와 같은 규칙) */
export function FactorMatrix({
  reroll,
  catalog,
}: {
  reroll: FactorReroll;
  catalog: FactorCatalog;
}) {
  const rows = useMemo(
    () =>
      compareIndividuals(
        reroll.rounds.map((r) =>
          evaluateIndividual(
            {
              id: String(r.round),
              name: rm.round(r.round),
              complete: r.complete,
              factors: r.factors,
            },
            { catalog, ctx: NO_GOAL_CONTEXT, criteria: NO_CRITERIA },
          ),
        ),
      ),
    [reroll, catalog],
  );
  const columns: Column<CompareRow>[] = [
    { key: 'name', header: m.factors.title, cell: (r) => r.name },
    ...reroll.rounds.map(({ round }): Column<CompareRow> => ({
      key: String(round),
      header: rm.round(round),
      cell: (r) => {
        const v = r.values[String(round)];
        if (!v) return <span class="uma-muted">—</span>;
        return (
          // 판정은 보이지 않는다: 목표 없이 비교하고 회차의 인자는 대개 확인 전이라 거의 모두 '확인 필요'가 된다
          <span class="factors-nowrap">
            {starText(v.stars)}
            {v.conflict && (
              <>
                <span class="factors-mark uma-strong" aria-hidden="true">
                  ?
                </span>
                <span class="uma-visually-hidden">{rm.conflict}</span>
              </>
            )}
          </span>
        );
      },
    })),
  ];
  const conflicted = rows.some((r) => Object.values(r.values).some((v) => v.conflict));
  return (
    <>
      {conflicted && <p class="uma-muted factors-legend">{rm.conflictLegend}</p>}
      <Table
        columns={columns}
        rows={rows}
        rowKey={(r) => r.name}
        caption={rm.byFactor}
        maxHeight="60vh"
      />
    </>
  );
}
