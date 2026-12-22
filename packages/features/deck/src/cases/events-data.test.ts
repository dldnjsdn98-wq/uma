import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardOptions } from '@uma/domain/deck';
import type { TrainingEvent } from '@uma/schema/data';

const DIR = resolve(import.meta.dirname, '../../../../data/generated/events/support');
const cards = readdirSync(DIR).map((file) => ({
  id: file.replace('.json', ''),
  events: (JSON.parse(readFileSync(resolve(DIR, file), 'utf8')) as { items: TrainingEvent[] })
    .items,
}));
const plain = (name: string) => name.replace(/^[①-⑨]\s*/, '').trim();

/** 다른 이벤트의 결과나 선택을 조건으로 적은 문구. 선택지 문구(대사)는 빼고 본다 */
const premises = cards.flatMap(({ id, events }) =>
  events.flatMap((event) =>
    event.choices.flatMap((choice) =>
      [...(event.condition ?? []), ...(choice.kind === 'choice' ? [] : [choice.label ?? ''])]
        .filter((text) => /[①-⑨「]|번째|선택/.test(text))
        .map((text) => ({ id, events, event, choice, text })),
    ),
  ),
);

/** 한 카드로 얻는 묶음마다의 스킬 이름 */
function named(id: string, names: readonly string[]) {
  const { events } = cards.find((c) => c.id === id)!;
  const ids = new Map(
    events.flatMap((e) =>
      e.choices.flatMap((c) =>
        c.outcomes.flatMap((o) =>
          o.rewards.flatMap((r) =>
            r.type === 'skillHint' && r.skillId && names.includes(r.nameKo)
              ? [[r.skillId, r.nameKo] as const]
              : [],
          ),
        ),
      ),
    ),
  );
  const eventSkills = [...ids.keys()];
  return cardOptions({ hintSkills: [], eventSkills }, events, new Set(eventSkills))
    .map((o) => o.skills.map((s) => ids.get(s)!).sort())
    .sort();
}

describe('실제 서포트 이벤트: 앞 단계의 선택이 조건인 이벤트(D69)', () => {
  it('30173: 직선 달인과 호전일식은 함께 못 얻는다', () => {
    expect(named('30173', ['직선 달인', '호전일식'])).toEqual([['직선 달인'], ['호전일식']]);
    expect(named('30173', ['직선 회복', '호전일식'])).toEqual([['직선 회복', '호전일식']]);
  });

  it('조건 문구를 모두 읽는다. 새 문구가 생기면 여기서 드러난다', () => {
    expect(premises.length).toBeGreaterThan(0);
    // 두 단계의 성공 여부가 조건인 것(30103)은 어느 쪽이든 같은 스킬을 주어 막을 것이 없다
    const outcome = /이벤트 (모두 성공|중 1개만 성공|모두 실패)$/;
    const unread = premises.filter(({ events, event, text }) => {
      if (outcome.test(text)) return false;
      const m = /^「([①-⑨]) (.+)」\s*이벤트에서 (\d+)번째 선택지 선택$/.exec(text);
      const step = m ? '①②③④⑤⑥⑦⑧⑨'.indexOf(m[1]!) + 1 : 0;
      const from = events.find((e) => e.step === step);
      return !(
        m &&
        from &&
        plain(from.nameKo) === m[2] &&
        from.choices[Number(m[3]) - 1]?.kind === 'choice' &&
        event.step !== null &&
        event.step > step
      );
    });
    expect(unread.map(({ id, text }) => `${id} ${text}`)).toEqual([]);
    for (const { id, event, text } of premises.filter((p) => outcome.test(p.text))) {
      const given = event.choices.map((c) =>
        c.outcomes.map((o) => o.rewards.flatMap((r) => (r.type === 'skillHint' ? r.skillId : []))),
      );
      expect(new Set(given.map((g) => JSON.stringify(g))).size, `${id} ${text}`).toBe(1);
    }
  });

  it('조건이 달린 갈래의 스킬을 챙기면 전제가 되는 선택이 앞에 있다', () => {
    let checked = 0;
    for (const { id, events, event, choice, text } of premises) {
      const at = /(\d+)번째/.exec(text);
      if (!at) continue;
      const step = '①②③④⑤⑥⑦⑧⑨'.indexOf(/[①-⑨]/.exec(text)![0]) + 1;
      const from = events.find((e) => e.step === step)!;
      const eventSkills = events.flatMap((e) =>
        e.choices.flatMap((c) =>
          c.outcomes.flatMap((o) =>
            o.rewards.flatMap((r) => (r.type === 'skillHint' && r.skillId ? [r.skillId] : [])),
          ),
        ),
      );
      for (const o of cardOptions({ hintSkills: [], eventSkills }, events, new Set(eventSkills))) {
        const i = o.picks.findIndex(
          (p) => p.eventId === event.id && p.choiceIndex === choice.index,
        );
        if (i < 0) continue;
        checked++;
        expect(o.picks.slice(0, i), `${id} ${text}`).toContainEqual(
          expect.objectContaining({ eventId: from.id, choiceIndex: Number(at[1]) - 1 }),
        );
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
