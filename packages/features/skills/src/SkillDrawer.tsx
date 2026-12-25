import { useEffect, useState } from 'preact/hooks';
import { conditionStyle } from '@uma/domain/race';
import { conditionKeyLabel, describeSkillGroups, type SkillIndex } from '@uma/domain/skills';
import type { CatalogView } from '@uma/data';
import type { FactorDetail, FileMeta, MarginsFile, SkillDetail } from '@uma/schema/data';
import { Badge, Drawer, HelpIcon } from '@uma/ui';
import { loadCatalog, loadDetails, loadFactors, loadMargins } from './data.ts';
import { m } from './messages.ts';
import { skillSourceLinks, toPace, type ActiveRace, type SkillRow } from './model.ts';
import {
  EffectsSection,
  FactorsSection,
  FamilySection,
  SourcesSection,
  SupportsSection,
} from './SkillDetailSections.tsx';
import { VerdictBadge, verdictReason } from './VerdictBadge.tsx';
import type { SkillPrefs } from './store.ts';

interface Loaded {
  /** 어느 스킬·코스의 자료인지 */
  id: string;
  courseKey: string | null;
  detail: SkillDetail | null;
  /** 스킬 상세 파일의 출처 */
  meta: FileMeta | null;
  catalog: CatalogView | null;
  factors: FactorDetail[];
  margins: MarginsFile | null;
}

export interface SkillDrawerProps {
  row: SkillRow | null;
  index: SkillIndex;
  race: ActiveRace;
  pace: SkillPrefs['pace'];
  onClose: () => void;
  onSelect: (id: string) => void;
}

/** 연 스킬의 자료. 스킬이나 코스를 바꾼 직후에는 이전 자료 대신 null(읽는 중)을 준다 */
function useLoaded(id: string | undefined, courseKey: string | null): Loaded | null {
  const [state, setState] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
    void Promise.all([
      safe(loadDetails(), null),
      safe(loadCatalog(), null),
      safe(loadFactors(), null),
      courseKey ? safe(loadMargins(courseKey), null) : Promise.resolve(null),
    ]).then(([details, catalog, factors, margins]) => {
      if (!alive) return;
      setState({
        id,
        courseKey,
        detail: details?.items.find((d) => d.id === id) ?? null,
        meta: details?.meta ?? null,
        catalog,
        factors:
          factors?.items.filter((f) => f.hintSkillIds.includes(id) || f.skillId === id) ?? [],
        margins,
      });
    });
    return () => {
      alive = false;
    };
  }, [id, courseKey]);
  return state && state.id === id && state.courseKey === courseKey ? state : null;
}

export function SkillDrawer({ row, index, race, pace, onClose, onSelect }: SkillDrawerProps) {
  const courseKey = race.courseKey;
  const loaded = useLoaded(row?.id, courseKey);
  if (!row) return null;
  const s = row.entry;
  const d = m.detail;
  const style = String(conditionStyle(toPace(pace)));
  const margin =
    row.judgement.verdict === 'banned'
      ? null
      : loaded?.margins?.items.find((r) => r.skillId === s.id && r.style === style);
  // null = 읽는 중. 상세가 없으면 빈 목록
  const groups = loaded && (loaded.detail ? describeSkillGroups(loaded.detail, race.distance) : []);
  const sources = loaded
    ? skillSourceLinks(
        loaded.meta,
        race.competition,
        row.judgement.verdict === 'banned',
        d.banSource,
      )
    : [];
  const supportName = (id: string) => loaded?.catalog?.support(id)?.display.label ?? id;
  return (
    <Drawer open onClose={onClose} title={s.name} titleExtra={<VerdictBadge row={row} />}>
      <div class="skills-detail" aria-busy={!loaded}>
        <div class="skills-row">
          <Badge>{m.kinds[s.kind]}</Badge>
          {s.passive && <Badge>{m.badge.passive}</Badge>}
          {s.harm === 'debuff' && <Badge tone="warn">{m.badge.debuff}</Badge>}
          {row.guide && <Badge tone="accent">{m.badge.guide}</Badge>}
          <span>{d.id(s.id)}</span>
        </div>
        {loaded?.detail?.description && <p>{loaded.detail.description}</p>}
        <dl class="skills-dl">
          <dt>{d.reason}</dt>
          <dd>{verdictReason(row)}</dd>
          <dt>{d.cost}</dt>
          <dd>{s.cost != null ? d.costValue(s.cost) : d.costNone}</dd>
          {margin && (
            <>
              <dt>
                {d.margin} <HelpIcon label={d.margin}>{d.marginHelp}</HelpIcon>
              </dt>
              <dd>{d.marginValue(margin.lengths)}</dd>
            </>
          )}
          {row.judgement.unknownKeys.length > 0 && (
            <>
              <dt>{d.unknownKeys}</dt>
              <dd>{[...new Set(row.judgement.unknownKeys.map(conditionKeyLabel))].join(', ')}</dd>
            </>
          )}
        </dl>

        <FamilySection id={s.id} index={index} onSelect={onSelect} />
        <EffectsSection groups={groups} />
        <SupportsSection entry={s} supportName={supportName} />
        <FactorsSection factors={loaded?.factors ?? []} index={index} />
        <SourcesSection sources={sources} />
      </div>
    </Drawer>
  );
}
