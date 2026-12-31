import type { GoalProfile } from '@uma/schema/goal';
import { Badge, CourseRail, Drawer, Field, Input, Segmented } from '@uma/ui';
import { m } from './messages.ts';
import { courseRail, GRADE_TONE, zoneText, type SkillRow } from './view.ts';

type Mark = 'none' | 'required' | 'excluded';

export interface WhyDrawerProps {
  row: SkillRow | null;
  profile: GoalProfile;
  onClose: () => void;
  onMark: (skillId: string, mark: Mark) => void;
  onWeight: (skillId: string, weight: number) => void;
}

/** '왜 이 등급인가'(GOAL-05) + 필수·제외·가중치 조정 */
export function WhyDrawer({ row, profile, onClose, onMark, onWeight }: WhyDrawerProps) {
  const v = row?.v;
  const adj = profile.adjustments;
  const mark: Mark = !v
    ? 'none'
    : adj.required.includes(v.skillId)
      ? 'required'
      : adj.excluded.includes(v.skillId)
        ? 'excluded'
        : 'none';
  const rail = courseRail(profile);
  return (
    <Drawer
      open={!!row}
      onClose={onClose}
      title={row?.name ?? ''}
      titleExtra={v && <Badge tone={GRADE_TONE[v.grade]}>{m.grades[v.grade]}</Badge>}
    >
      {v && row && (
        <div class="goal-stack" data-testid="why-drawer">
          <section class="goal-section" aria-label={m.why.title}>
            <h3 class="uma-section-title">{m.why.title}</h3>
            <ul class="goal-reasons">
              {v.reasons.map((r, i) => (
                <li key={i}>{m.reasons(r)}</li>
              ))}
            </ul>
          </section>
          <section class="goal-section" aria-label={m.why.zone}>
            <h3 class="uma-section-title">{m.why.zone}</h3>
            {v.zones.length === 0 ? (
              <p class="uma-muted">{m.why.zoneNone}</p>
            ) : (
              <CourseRail
                label={`${m.why.zone}: ${zoneText(v.zones, profile.course.distance)}`}
                length={profile.course.distance}
                endTick
                format={(x) => `${x}m`}
                segments={rail.segments}
                markers={rail.markers.filter((k) => k.tone === 'accent')}
                ranges={v.zones.map((z) => ({ from: z.start, to: z.end, tone: 'accent' as const }))}
              />
            )}
          </section>
          <Segmented<Mark>
            label={m.why.mark}
            value={mark}
            onChange={(next) => onMark(v.skillId, next)}
            items={(['none', 'required', 'excluded'] as const).map((k) => ({
              value: k,
              label: m.why.marks[k],
            }))}
          />
          <Field label={m.why.weight} help={m.why.weightHelp}>
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                min={0}
                max={3}
                step={0.25}
                value={String(v.weight)}
                onChange={(s) => {
                  const n = Number(s);
                  if (Number.isFinite(n) && s.trim() !== '') onWeight(v.skillId, n);
                }}
              />
            )}
          </Field>
        </div>
      )}
    </Drawer>
  );
}
