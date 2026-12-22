import type { CatalogOutput } from '../steps/catalog';
import type { PerformanceOutput } from '../steps/performance';
import type { SkillsOutput } from '../steps/skills';

/** 산출물끼리의 id 참조를 맞춰 본다(깨진 참조는 실패, 자료가 덜 온 것은 경고) */
export function crossCheck(
  cat: CatalogOutput,
  sk: SkillsOutput,
  perf: PerformanceOutput,
  warnings: string[],
): void {
  const chars = new Set(cat.characters.map((c) => c.id));
  for (const c of cat.cards)
    if (!chars.has(c.characterId)) throw new Error(`card ${c.id}: 없는 캐릭터 ${c.characterId}`);
  const skillIds = new Set(sk.index.map((s) => s.id));
  let missingSkill = 0;
  for (const c of cat.cards)
    for (const list of Object.values(c.skills))
      for (const id of list) if (!skillIds.has(id)) missingSkill++;
  for (const s of cat.supports)
    for (const id of [...s.hintSkills, ...s.eventSkills]) if (!skillIds.has(id)) missingSkill++;
  if (missingSkill)
    warnings.push(`카드·서포트가 참조하는 스킬 중 스킬 인덱스에 없는 것: ${missingSkill}건`);
  const supportIds = new Set(cat.supports.map((s) => s.id));
  for (const p of perf.slim)
    if (!supportIds.has(p.id)) throw new Error(`support-performance ${p.id}: 없는 서포트`);
  const perfIds = new Set(perf.slim.map((p) => p.id));
  const noPerf = cat.supports.filter((s) => !perfIds.has(s.id)).map((s) => s.id);
  if (noPerf.length) warnings.push(`성능 자료 없는 서포트: ${noPerf.join(', ')}`);
}
