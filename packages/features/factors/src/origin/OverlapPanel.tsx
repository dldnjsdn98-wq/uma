import type { OverlapKind } from '@uma/domain/factors';
import {
  Badge,
  Button,
  HelpIcon,
  Panel,
  Skeleton,
  Table,
  type BadgeTone,
  type Column,
} from '@uma/ui';
import { starText } from '../view.tsx';
import { originDataFailed } from './data.ts';
import { om } from './messages.ts';
import type { MissingPart, OverlapRow } from './model.ts';
import type { Origins } from './use-origins.ts';

const TONE: Record<OverlapKind, BadgeTone> = {
  covered: 'ok',
  awakening: 'neutral',
  chance: 'neutral',
  keep: 'accent',
  target: 'neutral',
  none: 'neutral',
};

/** 이 개체를 부모로 쓸 때 본육성 주자·덱·조부모와 겹치는 인자(FAC-12). 보여 주기만 한다 */
export function OverlapPanel({
  origins: { overlap, routeText },
  onFill,
}: {
  origins: Origins;
  /** 없는 정보를 넣는 곳으로 간다 */
  onFill: (part: MissingPart) => void;
}) {
  // 데이터를 못 읽었으면 키운 정보 쪽에서 알리고 다시 읽는다
  if (!overlap && originDataFailed.value) return null;
  const columns: Column<OverlapRow>[] = [
    {
      key: 'factor',
      header: om.col.factor,
      cell: (r) => (
        <>
          {r.name} <span class="uma-muted factors-nowrap">{starText(r.stars)}</span>
        </>
      ),
    },
    {
      key: 'overlap',
      header: om.col.overlap,
      cell: (r) => <Badge tone={TONE[r.kind]}>{om.overlapKinds[r.kind]}</Badge>,
    },
    {
      key: 'where',
      header: om.col.where,
      cell: (r) => r.routes.map(routeText).join(', '),
      phone: { under: 'factor' },
    },
  ];
  return (
    <Panel>
      <div class="factors-stack">
        <div class="factors-row">
          <strong>{om.overlap}</strong>
          <HelpIcon>{om.overlapHelp}</HelpIcon>
        </div>
        {!overlap ? (
          <Skeleton lines={3} />
        ) : (
          <>
            {overlap.missing.length > 0 && (
              <div class="factors-row">
                <span class="uma-muted">{om.missing}</span>
                {overlap.missing.map((k) => (
                  <Button key={k} size="sm" onClick={() => onFill(k)}>
                    {om.missingParts[k]}
                  </Button>
                ))}
              </div>
            )}
            {overlap.rows.length > 0 ? (
              <Table
                columns={columns}
                rows={overlap.rows}
                rowKey={(r) => r.id}
                caption={om.overlap}
              />
            ) : (
              <p class="uma-muted factors-legend">{om.noOverlap}</p>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
