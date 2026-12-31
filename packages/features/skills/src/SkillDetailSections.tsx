/** 스킬 상세 패널의 구역들. 자료를 읽고 고르는 일은 SkillDrawer가 한다 */
import type { SkillGroupText, SkillEntry, SkillIndex } from '@uma/domain/skills';
import type { FactorDetail } from '@uma/schema/data';
import { Badge, Chip, ChipGroup, Icon, Skeleton } from '@uma/ui';
import { factorColor, factorEffectLines } from './factor-model.ts';
import { m } from './messages.ts';
import type { SourceLink } from './model.ts';

const d = m.detail;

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

/** 같은 계열: 상위, 하위, 그 밖 */
export function FamilySection({
  id,
  index,
  onSelect,
}: {
  id: string;
  index: SkillIndex;
  onSelect: (id: string) => void;
}) {
  const upper = index.upper(id);
  const lower = index.lower(id);
  const others = index
    .family(id)
    .filter((x) => x !== id && !upper.includes(x) && !lower.includes(x));
  if (upper.length === 0 && lower.length === 0 && others.length === 0) return null;
  return (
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
  );
}

/** 효과 한 분기: 효과, 지속, 재발동, 조건, 원문 */
function EffectGroup({ group, title }: { group: SkillGroupText; title: string | null }) {
  return (
    <div class="skills-stack">
      {title && <strong>{title}</strong>}
      <ul class="skills-list">
        {group.effects.map((e, k) => (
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
        <dd>{group.duration.text}</dd>
        {group.cooldown && (
          <>
            <dt>{d.cooldown}</dt>
            <dd>{group.cooldown.text}</dd>
          </>
        )}
        {group.precondition && (
          <>
            <dt>{d.precondition}</dt>
            <dd>{group.precondition.join(' 또는 ')}</dd>
          </>
        )}
        <dt>{d.condition}</dt>
        <dd>
          {group.condition.map((c, k) => (
            <div key={k}>{c}</div>
          ))}
        </dd>
        <dt>{d.raw}</dt>
        <dd>
          <code>{[group.raw.precondition, group.raw.condition].filter(Boolean).join(' / ')}</code>
        </dd>
      </dl>
    </div>
  );
}

/** groups가 null이면 아직 읽는 중 */
export function EffectsSection({ groups }: { groups: readonly SkillGroupText[] | null }) {
  return (
    <section>
      <h3>{d.effects}</h3>
      {!groups && <Skeleton lines={3} />}
      {groups?.map((g, i) => (
        <EffectGroup key={i} group={g} title={groups.length > 1 ? d.branch(i + 1) : null} />
      ))}
    </section>
  );
}

function SupportChips({
  label,
  ids,
  supportName,
}: {
  label: string;
  ids: readonly string[];
  supportName: (id: string) => string;
}) {
  if (ids.length === 0) return null;
  return (
    <>
      <span>{label}</span>
      <ChipGroup>
        {ids.map((id) => (
          <Chip key={id}>{supportName(id)}</Chip>
        ))}
      </ChipGroup>
    </>
  );
}

export function SupportsSection({
  entry: s,
  supportName,
}: {
  entry: SkillEntry;
  supportName: (id: string) => string;
}) {
  if (s.hintSupports.length === 0 && s.eventSupports.length === 0) return null;
  return (
    <section>
      <h3>{d.supports}</h3>
      <SupportChips label={d.hint} ids={s.hintSupports} supportName={supportName} />
      <SupportChips label={d.event} ids={s.eventSupports} supportName={supportName} />
    </section>
  );
}

export function FactorsSection({
  factors,
  index,
}: {
  factors: readonly FactorDetail[];
  index: SkillIndex;
}) {
  if (factors.length === 0) return null;
  return (
    <section>
      <h3>{d.factors}</h3>
      {factors.map((f) => (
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
  );
}

export function SourcesSection({ sources }: { sources: readonly SourceLink[] }) {
  if (sources.length === 0) return null;
  return (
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
  );
}
