import { pick, rng } from '../../../../fixtures/shared/random.mjs';
import { data, legacy } from '../lib/legacy.mjs';
import { meta } from './common.mjs';

/** 균형 덱 */
export async function deckCases() {
  const catalog = data('catalog.json');
  const skillsDb = data('skills.json');
  const { events } = data('events.json');
  const performanceDb = data('support-performance.json');
  const { balancedDeck, BALANCED_WEIGHTS } = await legacy('balanced-deck.js');
  const { rankSkills, families, recommendationPool } = await legacy('recommendation-engine.js');
  const familyMap = families(skillsDb.skills);
  const allSupports = catalog.supports.map((s) => ({ ...s, id: String(s.id) }));
  const ssr = allSupports.filter((s) => s.rarity === 3).map((s) => s.id);
  const chars = [...new Set(catalog.cards.map((c) => c.characterId))].sort((a, b) => a - b);
  const r = rng(4);
  const cases = [];
  for (const ev of events) {
    for (const style of ['1', '2', '3', '4']) {
      for (const includeLower of [false, true]) {
        const ownedSsr = pick(r, ssr, 40 + Math.floor(r() * 60)).sort();
        const runnerCharacterId = chars[Math.floor(r() * chars.length)];
        const ranked = rankSkills(skillsDb.skills, {
          event: ev,
          style,
          bookmarks: [],
          required: [],
          mainSkills: new Set(),
          familyMap,
        });
        const trainable = ranked.filter(
          (s) => s.localized && s.factorEligible && (s.hint.length || s.event.length),
        );
        const own = allSupports.filter((c) => c.rarity < 3 || ownedSsr.includes(c.id));
        const allowed = recommendationPool(allSupports, includeLower);
        const report = balancedDeck({
          owned: recommendationPool(own, includeLower),
          all: allowed,
          supports: skillsDb.supports,
          ranked: trainable,
          performance: performanceDb.cards.filter((c) => allowed.some((x) => x.id === c.id)),
          runnerCharacterId,
          bodySkills: [],
          level: 50,
          weights: BALANCED_WEIGHTS,
        });
        cases.push({
          eventId: ev.id,
          style,
          includeLowerRarity: includeLower,
          runnerCharacterId: String(runnerCharacterId),
          ownedSsr,
          expected: { deck: report.deck, missingRequired: report.missingRequired ?? [] },
        });
      }
    }
  }
  return {
    meta: meta(
      '균형 덱',
      'balanced-deck.js balancedDeck (rankSkills → 육성 가능 스킬, level 50, 기본 가중치)',
    ),
    notes: [
      'owned = R·SR 전부 + ownedSsr, includeLowerRarity=false면 SSR만 후보',
      `기본 가중치: ${JSON.stringify(BALANCED_WEIGHTS)}`,
    ],
    cases,
  };
}
