/** 접어 두는 자세한 내용: 스킬 구성, 발동하지 않는 스킬, 스탯, 온존 계산 근거 */
import {
  SKILL_GROUPS,
  type RunnerAnalysis,
  type RunnerStamina,
  type SkillComposition,
  type StatRow as StatLine,
} from '@uma/domain/runner-analysis';
import { Chip, Collapsible, Table, type Column } from '@uma/ui';
import { m } from './messages.ts';
import type { SkillNames } from './view.ts';

function Skills({ skills, names }: { skills: SkillComposition; names: SkillNames }) {
  const groups = SKILL_GROUPS.filter((g) => skills.groups[g].length > 0);
  const total = SKILL_GROUPS.reduce((n, g) => n + skills.groups[g].length, 0);
  return (
    <Collapsible look="row" plain title={m.detail.skills} value={m.many(total)}>
      <div class="runners-stack">
        {groups.length === 0 && <span class="uma-muted">{m.detail.noSkills}</span>}
        {groups.map((g) => (
          <section key={g} class="runners-section" aria-labelledby={`runners-group-${g}`}>
            <h3 id={`runners-group-${g}`} class="uma-section-title">
              {m.detail.groupTitle(m.detail.group[g], skills.groups[g].length)}
            </h3>
            <div class="runners-chips">
              {skills.groups[g].map((s) => (
                <Chip key={s.skillId} icon={s.blockedBy.length > 0 ? 'warning' : undefined}>
                  {names(s.skillId)}
                  {s.blockedBy.length > 0 && (
                    <span class="uma-muted">
                      {m.detail.blocked(s.blockedBy.map(names).join(', '))}
                    </span>
                  )}
                </Chip>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Collapsible>
  );
}

function Unusable({ skills, names }: { skills: SkillComposition; names: SkillNames }) {
  const count = skills.unusable.length + skills.unknown.length;
  if (count === 0) return null;
  return (
    <Collapsible look="row" plain title={m.detail.unusable} value={m.many(count)}>
      <ul class="uma-rows uma-rows--plain">
        {skills.unusable.map((s) => (
          <li key={s.skillId} class="uma-row">
            <span class="uma-row__main">{names(s.skillId)}</span>
            <span class="uma-row__meta">{m.detail.reason[s.reason]}</span>
          </li>
        ))}
        {skills.unknown.map((id) => (
          <li key={id} class="uma-row">
            <span class="uma-row__main">{id}</span>
            <span class="uma-row__meta">{m.detail.unknown}</span>
          </li>
        ))}
      </ul>
    </Collapsible>
  );
}

const num = (v: number | null) => (v == null ? m.compare.empty : v.toLocaleString('ko-KR'));

function Stats({ rows }: { rows: readonly StatLine[] }) {
  const aimed = rows.some((r) => r.target != null);
  const columns: Column<StatLine>[] = [
    { key: 'name', header: m.detail.stats, cell: (r) => m.stats[r.key] },
    { key: 'value', header: m.runners.label, numeric: true, cell: (r) => num(r.value) },
    ...(aimed
      ? [
          {
            key: 'target',
            header: m.detail.target,
            numeric: true,
            cell: (r: StatLine) =>
              `${num(r.target)}${r.diff != null ? ` (${m.detail.diff(r.diff)})` : ''}`,
          },
        ]
      : []),
    {
      key: 'weight',
      header: m.detail.weight,
      numeric: true,
      cell: (r) => `${Math.round(r.weight * 100)}%`,
    },
  ];
  return (
    <Collapsible look="row" plain title={m.detail.stats}>
      <Table columns={columns} rows={rows} rowKey={(r) => r.key} caption={m.detail.stats} />
    </Collapsible>
  );
}

function StaminaBasis({ stamina, names }: { stamina: RunnerStamina; names: SkillNames }) {
  if (stamina.kind === 'missing') return null;
  const { result, heals } = stamina;
  const list = (ids: readonly string[]) => ids.map(names).join(', ') || m.detail.none;
  const lines: [string, string][] = [
    [m.detail.margin, m.detail.marginValue(result.marginHp)],
    [m.detail.reach, `${result.reachPct}%`],
    [m.detail.heals, list(heals.before)],
    ...(heals.inside.length > 0
      ? [[m.detail.healsInside, list(heals.inside)] as [string, string]]
      : []),
    ...(heals.after.length > 0
      ? [[m.detail.healsAfter, list(heals.after)] as [string, string]]
      : []),
    [m.detail.assumed, m.detail.assumedValue],
  ];
  return (
    <Collapsible look="row" plain title={m.detail.stamina}>
      <dl class="runners-facts">
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt class="uma-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Collapsible>
  );
}

export function Details({ analysis, names }: { analysis: RunnerAnalysis; names: SkillNames }) {
  return (
    <div>
      <Skills skills={analysis.skills} names={names} />
      <Unusable skills={analysis.skills} names={names} />
      <Stats rows={analysis.stats} />
      <StaminaBasis stamina={analysis.stamina} names={names} />
    </div>
  );
}
