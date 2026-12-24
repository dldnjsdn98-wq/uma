import type { OverlapKind } from '@uma/domain/factors';
import {
  Badge,
  Button,
  HelpIcon,
  Panel,
  Skeleton,
  Switch,
  Table,
  type BadgeTone,
  type Column,
} from '@uma/ui';
import { persisted } from '@uma/runtime';
import { prefsStore } from '../store.ts';
import { starText } from '../view.tsx';
import { originDataFailed } from './data.ts';
import { toggleExcluded } from './exclude.ts';
import { om } from './messages.ts';
import type { MissingPart, OverlapRow } from './model.ts';
import type { Origins } from './use-origins.ts';

const prefs = persisted(prefsStore);

const TONE: Record<OverlapKind, BadgeTone> = {
  covered: 'ok',
  awakening: 'neutral',
  chance: 'neutral',
  keep: 'accent',
  target: 'neutral',
  none: 'neutral',
};

/** 이 개체를 부모로 쓸 때 본육성 주자·덱·조부모와 겹치는 인자(FAC-12). 목표에 도움이 안 되는 스킬은 켜야 보인다 */
export function OverlapPanel({
  origins: { overlap, routeText },
  goalId,
  onFill,
}: {
  origins: Origins;
  /** 지금 목표. 없으면 빼는 단추를 숨긴다 */
  goalId: string | undefined;
  /** 없는 정보를 넣는 곳으로 간다 */
  onFill: (part: MissingPart) => void;
}) {
  // 데이터를 못 읽었으면 키운 정보 쪽에서 알리고 다시 읽는다
  if (!overlap && originDataFailed.value) return null;
  const hidden = overlap?.rows.filter((r) => r.unneeded).length ?? 0;
  const showAll = prefs.value.value.showUnneeded ?? false;
  const rows = overlap?.rows.filter((r) => showAll || !r.unneeded) ?? [];
  const columns: Column<OverlapRow>[] = [
    {
      key: 'factor',
      header: om.col.factor,
      cell: (r) => (
        <>
          <span class={r.excluded.length ? 'uma-muted' : undefined}>{r.name}</span>{' '}
          <span class="uma-muted factors-nowrap">{starText(r.stars)}</span>
        </>
      ),
    },
    {
      key: 'overlap',
      header: om.col.overlap,
      cell: (r) => <Badge tone={TONE[r.kind]}>{om.overlapKinds[r.kind]}</Badge>,
      // 폰에서는 이름 아래로: 빼는 단추가 표 밖으로 밀리지 않게
      phone: { under: 'factor' },
    },
    {
      key: 'where',
      header: om.col.where,
      cell: (r) => r.routes.map(routeText).join(', '),
      phone: { under: 'factor' },
    },
    ...(goalId
      ? [
          {
            key: 'exclude',
            header: om.col.exclude,
            cell: (r: OverlapRow) => (
              <Button
                size="sm"
                // 다른 길이 없는 목표 스킬은 덜 눈에 띄게
                variant={
                  !r.excluded.length && (r.kind === 'keep' || r.kind === 'target')
                    ? 'ghost'
                    : 'secondary'
                }
                aria-label={r.excluded.length ? om.includeLabel(r.name) : om.excludeLabel(r.name)}
                onClick={() => void toggleExcluded(goalId, r)}
              >
                {r.excluded.length ? om.include : om.exclude}
              </Button>
            ),
          },
        ]
      : []),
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
            {rows.length > 0 ? (
              <div class="factors-overlap">
                <Table columns={columns} rows={rows} rowKey={(r) => r.id} caption={om.overlap} />
              </div>
            ) : (
              !hidden && <p class="uma-muted factors-legend">{om.noOverlap}</p>
            )}
            {hidden > 0 && (
              <Switch
                label={om.showUnneeded(hidden)}
                checked={showAll}
                onChange={(on) => void prefs.update((v) => ({ ...v, showUnneeded: on }))}
              />
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
