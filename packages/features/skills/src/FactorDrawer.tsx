import { Badge, Chip, ChipGroup, Drawer } from '@uma/ui';
import { factorEffectLines, type FactorRow } from './factor-model.ts';
import { m } from './messages.ts';

export interface FactorDrawerProps {
  factor: FactorRow;
  skillName: (id: string) => string | undefined;
  onClose: () => void;
}

/** 인자 상세 패널: 효과, 힌트 스킬, 획득 참고, 메모 */
export function FactorDrawer({ factor, skillName, onClose }: FactorDrawerProps) {
  return (
    <Drawer
      open
      onClose={onClose}
      title={factor.name}
      titleExtra={<Badge>{factor.category}</Badge>}
    >
      <div class="skills-detail">
        <section>
          <h3>{m.factor.effects}</h3>
          <ul class="skills-list">
            {factorEffectLines(factor.rawEffects, skillName).map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </section>
        {factor.hintSkillIds.length > 0 && (
          <section>
            <h3>{m.factor.hintSkills}</h3>
            <ChipGroup>
              {factor.hintSkillIds.map((id) => (
                <Chip key={id} factor="white">
                  {skillName(id) ?? id}
                </Chip>
              ))}
            </ChipGroup>
          </section>
        )}
        {factor.conditionHint && (
          <section>
            <h3>{m.factor.condition}</h3>
            <p>{factor.conditionHint}</p>
          </section>
        )}
        {factor.note && (
          <section>
            <h3>{m.factor.note}</h3>
            <p>{factor.note}</p>
          </section>
        )}
      </div>
    </Drawer>
  );
}
