import { useEffect, useState } from 'preact/hooks';
import { conditionStyle } from '@uma/domain/race';
import { conditionKeyLabel, describeSkillGroups, type SkillIndex } from '@uma/domain/skills';
import type { CatalogView } from '@uma/data';
import type { FactorDetail, FileMeta, MarginsFile, SkillDetail } from '@uma/schema/data';
import { Badge, Chip, ChipGroup, Drawer, HelpIcon, Icon, Skeleton } from '@uma/ui';
import { loadCatalog, loadDetails, loadFactors, loadMargins } from './data.ts';
import { m } from './messages.ts';
import {
  factorColor,
  factorEffectLines,
  skillSourceLinks,
  toPace,
  type ActiveRace,
  type SkillRow,
} from './model.ts';
import { VerdictBadge } from './VerdictBadge.tsx';
import type { SkillPrefs } from './store.ts';

interface Loaded {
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

function useLoaded(id: string | undefined, courseKey: string | null): Loaded | null {
  const [state, setState] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setState(null);
    const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
    void Promise.all([
      safe(loadDetails(), null),
      safe(loadCatalog(), null),
      safe(loadFactors(), null),
      courseKey ? safe(loadMargins(courseKey), null) : Promise.resolve(null),
    ]).then(([details, catalog, factors, margins]) => {
      if (!alive) return;
      setState({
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
  return state;
}

function SkillLinks({
  ids,
  index,
  onSelect,
}: {
  ids: readonly string[];
  index: SkillIndex;
  onSelect: (id: string) => void;
}) {
  return (
    <ChipGroup>
      {ids.map((id) => (
        <Chip key={id} onClick={() => onSelect(id)}>
          {index.byId(id)?.name ?? id}
        </Chip>
      ))}
    </ChipGroup>
  );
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
  const groups = loaded?.detail ? describeSkillGroups(loaded.detail, race.distance) : [];
  const upper = index.upper(s.id);
  const lower = index.lower(s.id);
  const others = index
    .family(s.id)
    .filter((x) => x !== s.id && !upper.includes(x) && !lower.includes(x));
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
    <Drawer
      open
      onClose={onClose}
      title={s.name}
      titleExtra={<VerdictBadge judgement={row.judgement} />}
    >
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
              <dd>{row.judgement.unknownKeys.map(conditionKeyLabel).join(', ')}</dd>
            </>
          )}
        </dl>

        {(upper.length > 0 || lower.length > 0 || others.length > 0) && (
          <section>
            <h3>{d.family}</h3>
            {upper.length > 0 && (
              <>
                <span>{d.upper}</span>
                <SkillLinks ids={upper} index={index} onSelect={onSelect} />
              </>
            )}
            {lower.length > 0 && (
              <>
                <span>{d.lower}</span>
                <SkillLinks ids={lower} index={index} onSelect={onSelect} />
              </>
            )}
            {others.length > 0 && <SkillLinks ids={others} index={index} onSelect={onSelect} />}
          </section>
        )}

        <section>
          <h3>{d.effects}</h3>
          {!loaded && <Skeleton lines={3} />}
          {groups.map((g, i) => (
            <div key={i} class="skills-stack">
              {groups.length > 1 && <strong>{d.branch(i + 1)}</strong>}
              <ul class="skills-list">
                {g.effects.map((e, k) => (
                  <li key={k}>
                    {e.text}
                    {e.others && (
                      <>
                        {' '}
                        <Badge>{d.others}</Badge>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <dl class="skills-dl">
                <dt>{d.duration}</dt>
                <dd>{g.duration.text}</dd>
                {g.cooldown && (
                  <>
                    <dt>{d.cooldown}</dt>
                    <dd>{g.cooldown.text}</dd>
                  </>
                )}
                {g.precondition && (
                  <>
                    <dt>{d.precondition}</dt>
                    <dd>{g.precondition.join(' 또는 ')}</dd>
                  </>
                )}
                <dt>{d.condition}</dt>
                <dd>
                  {g.condition.map((c, k) => (
                    <div key={k}>{c}</div>
                  ))}
                </dd>
                <dt>{d.raw}</dt>
                <dd>
                  <code>{[g.raw.precondition, g.raw.condition].filter(Boolean).join(' / ')}</code>
                </dd>
              </dl>
            </div>
          ))}
        </section>

        {(s.hintSupports.length > 0 || s.eventSupports.length > 0) && (
          <section>
            <h3>{d.supports}</h3>
            {s.hintSupports.length > 0 && (
              <>
                <span>{d.hint}</span>
                <ChipGroup>
                  {s.hintSupports.map((id) => (
                    <Chip key={id}>{supportName(id)}</Chip>
                  ))}
                </ChipGroup>
              </>
            )}
            {s.eventSupports.length > 0 && (
              <>
                <span>{d.event}</span>
                <ChipGroup>
                  {s.eventSupports.map((id) => (
                    <Chip key={id}>{supportName(id)}</Chip>
                  ))}
                </ChipGroup>
              </>
            )}
          </section>
        )}

        {loaded && loaded.factors.length > 0 && (
          <section>
            <h3>{d.factors}</h3>
            {loaded.factors.map((f) => (
              <div key={f.id ?? f.name} class="skills-stack">
                <div class="skills-row">
                  <Chip factor={factorColor(f)}>{f.name}</Chip>
                  <Badge>{f.category}</Badge>
                </div>
                <ul class="skills-list">
                  {factorEffectLines(f.rawEffects, (id) => index.byId(id)?.name).map((t, k) => (
                    <li key={k}>{t}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
        {sources.length > 0 && (
          <section>
            <h3>{d.sources}</h3>
            <ul class="skills-list">
              {sources.map((l) => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.label} <Icon name="external" />
                  </a>
                  {l.checkedAt && <> ({d.checkedAt(l.checkedAt)})</>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Drawer>
  );
}
