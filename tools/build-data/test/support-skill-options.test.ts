/** 서포트의 이벤트 스킬 묶음(T07 추천 덱): 덱 화면의 cardOptions와 같은 값을 내는지 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type {
  SupportsFile,
  SupportSkillOptionsFile,
  TrainingEvent,
  TrainingEventsFile,
} from '@uma/schema/data';
import { cardOptions } from '@uma/domain/deck';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const supports = readJson<SupportsFile>(path.join(GENERATED, 'supports.json')).items;
const { items } = readJson<SupportSkillOptionsFile>(
  path.join(GENERATED, 'support-skill-options.json'),
);
const optionsOf = new Map(items.map((x) => [x.id, x.options]));
const eventsOf = (id: string): TrainingEvent[] | null => {
  const file = path.join(GENERATED, 'events/support', `${id}.json`);
  return fs.existsSync(file) ? readJson<TrainingEventsFile>(file).items : null;
};

/** 순서 없이 견주는 열쇠 */
const key = (options: readonly (readonly string[])[]) =>
  options
    .map((o) => [...o].sort().join())
    .sort()
    .join(' | ');

/** 쓰는 쪽(T07)이 하는 일: 파일의 묶음에서 원하는 스킬만 남기고, 다른 묶음에 포함되는 것을 뺀다 */
function filtered(card: SupportsFile['items'][number], wanted: ReadonlySet<string>): string[][] {
  const hints = card.hintSkills.filter((id) => wanted.has(id));
  const eventOnly = card.eventSkills.filter((id) => !card.hintSkills.includes(id));
  const all = (optionsOf.get(card.id) ?? [eventOnly]).map((o) => [
    ...hints,
    ...o.filter((id) => wanted.has(id)),
  ]);
  const unique = [...new Map(all.map((o) => [key([o]), o])).values()];
  const kept = unique.filter(
    (a) => !unique.some((b) => b !== a && a.every((id) => b.includes(id))),
  );
  return kept.filter((o) => o.length);
}

/** 늘 같은 순서로 나오는 난수(0~1) */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

describe('support-skill-options.json', () => {
  it('묶음이 둘 이상인 카드만 있고, 힌트로도 주는 스킬은 없다', () => {
    expect(items.length).toBeGreaterThan(100);
    const byId = new Map(supports.map((s) => [s.id, s]));
    for (const { id, options } of items) {
      const card = byId.get(id)!;
      expect(options.length, id).toBeGreaterThan(1);
      for (const skill of options.flat()) {
        expect(card.eventSkills, id).toContain(skill);
        expect(card.hintSkills, id).not.toContain(skill);
      }
    }
  });

  it('모든 서포트에서 무작위로 고른 스킬로 거른 묶음이 cardOptions와 같다', () => {
    const next = random(7);
    const different: string[] = [];
    for (const card of supports) {
      const events = eventsOf(card.id);
      const all = [...new Set([...card.hintSkills, ...card.eventSkills])];
      for (let i = 0; i < 20; i++) {
        // 처음은 모든 스킬, 그다음은 적게도 많이도 고른다
        const rate = i === 0 ? 1 : next();
        const wanted = new Set(all.filter(() => i === 0 || next() < rate));
        const expected = key(cardOptions(card, events, wanted).map((o) => o.skills));
        if (key(filtered(card, wanted)) !== expected)
          different.push(`${card.id} [${[...wanted].join()}]`);
      }
    }
    expect(different).toEqual([]);
  });
});
