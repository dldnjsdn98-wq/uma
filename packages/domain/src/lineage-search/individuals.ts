/**
 * 인자 평가(FAC)의 실제 개체 → 가계도 후보. 육성 카드(cardId)가 있는 개체만 쓴다.
 * - 적인자: 이름이 마장·거리·각질 10종인 행(별 모름은 1★로 본다). 개체 인자 목록은 본인 + 부모 몫이라
 *   부모 칸에 둘 때는 전부, 조부모 칸에 둘 때는 가장 별이 많은 적인자 하나(본인 추정)만 쓴다
 * - 스킬: 인자 사전에서 스킬로 연결되는 행(흰 인자·녹인자) → 스킬 id별 최대 별
 */
import type { FactorIndividual } from '@uma/schema/factors';
import type { FactorCatalog } from '../factors/catalog.ts';
import { aptitudeKeyOf, type RedFactor } from '../grades/index.ts';
import type { IndividualSource } from '../lineage/foundations.ts';

export function toIndividualSource(
  ind: FactorIndividual,
  catalog: FactorCatalog | null,
): IndividualSource | null {
  if (!ind.cardId) return null;
  const factors: RedFactor[] = [];
  const skills: Record<string, number> = {};
  for (const f of ind.factors) {
    const stars = f.stars ?? 1;
    const red = aptitudeKeyOf(f.name);
    if (red && (!f.category || f.category === 'aptitude')) {
      factors.push({ type: red, stars });
      continue;
    }
    const skill = catalog?.get(f.name)?.skill;
    if (skill) skills[skill.id] = Math.max(skills[skill.id] ?? 0, stars);
  }
  const own = factors.reduce<RedFactor | null>(
    (best, f) => (!best || f.stars > best.stars ? f : best),
    null,
  );
  return { id: ind.id, name: ind.name, cardId: ind.cardId, factors, own, skills };
}
