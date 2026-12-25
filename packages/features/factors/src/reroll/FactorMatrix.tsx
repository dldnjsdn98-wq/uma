import type { ComponentChildren } from 'preact';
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
import { StarCell } from '../view.tsx';
import { rm } from './messages.ts';

const NO_CRITERIA = { minSkills: 0, minHidden: 0, required: [] };

/** 넓은 화면과 폰에서 다르게 적는다: 폰(360px)에서도 다섯 회차가 옆으로 밀지 않고 보이게 짧게 줄인다 */
const Fit = ({ wide, phone }: { wide: ComponentChildren; phone: ComponentChildren }) => (
  <>
    <span class="factors-wide">{wide}</span>
    <span class="factors-phone">{phone}</span>
  </>
);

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
      header: <Fit wide={rm.round(round)} phone={rm.roundShort(round)} />,
      cell: (r) => {
        const v = r.values[String(round)];
        if (!v) return <span class="uma-muted">—</span>;
        // 판정은 보이지 않는다: 목표 없이 비교하고 회차의 인자는 대개 확인 전이라 거의 모두 '확인 필요'가 된다
        return <Fit wide={<StarCell stars={v.stars} />} phone={rm.starsShort(v.stars)} />;
      },
    })),
  ];
  const unsure = rows.some((r) => Object.values(r.values).some((v) => v.stars == null));
  return (
    <>
      {unsure && <p class="uma-muted factors-legend factors-wide">{rm.unsureLegend}</p>}
      <p class="uma-muted factors-legend factors-phone">{rm.phoneLegend(unsure)}</p>
      <div class="factors-matrix">
        <Table
          columns={columns}
          rows={rows}
          rowKey={(r) => r.name}
          caption={rm.byFactor}
          maxHeight="60vh"
        />
      </div>
    </>
  );
}
