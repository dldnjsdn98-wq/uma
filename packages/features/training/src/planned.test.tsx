// @vitest-environment jsdom
/** 덱에서 정한 선택지(TRN-11): 오버레이·버블에 보내는 값과 표시 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { TrainingEventsFile } from '@uma/schema/data';
import {
  buildEventIndex,
  buildSkillDictionary,
  replay,
  type TrainingEntry,
  type TrainingEntryBody,
} from '@uma/domain/training';
import { m } from './messages.ts';
import { OverlayView } from './Overlay.tsx';
import { overlaySnapshot } from './overlay-model.ts';
import { sourceChoices } from './sources.ts';

afterEach(cleanup);
const choice = (index: number, label: string, skillId: string, nameKo: string) => ({
  index,
  label,
  kind: 'choice',
  outcomes: [{ when: null, rewards: [{ type: 'skillHint', skillId, nameKo, hintLv: 2 }], raw: [] }],
});
const events = buildEventIndex({
  supports: [
    {
      id: '30001',
      file: {
        items: [
          {
            id: 'e1',
            nameKo: '모퉁이에선 조심할게요',
            step: null,
            choices: [
              choice(0, '첫째', '200332', '좋은 출발'),
              choice(1, '둘째', '200762', '외장 탱크'),
            ],
          },
        ],
      } as unknown as TrainingEventsFile,
    },
  ],
});
const skills = buildSkillDictionary([
  { id: '200762', name: '외장 탱크', cost: 180 },
  { id: '200332', name: '좋은 출발', cost: 120 },
]);
const deck: TrainingEntryBody = { kind: 'deck', deck: { supports: ['30001'] } };
const snap = (...bodies: (TrainingEntryBody & { key?: string })[]) =>
  overlaySnapshot({
    state: replay(
      [deck, ...bodies].map((b, i) => ({ key: `k${i}`, ...b, seq: i + 1, at: i }) as TrainingEntry),
      { events, skills },
    ),
    live: 'on',
    eventOnScreen: true,
    events,
    skills,
    profile: null,
    names: null,
    attribution: null,
  });
const plan: TrainingEntryBody = {
  kind: 'plan-choices',
  choices: [{ cardId: '30001', eventId: 'e1', choiceIndex: 1, skillIds: ['200762'] }],
};
const event = {
  key: 'event:e1',
  kind: 'event' as const,
  title: '모퉁이에선 조심할게요',
  choices: [],
};

describe('덱에서 정한 선택지(TRN-11)', () => {
  it('정한 선택지가 맨 앞에 오고 표시와 얻는 스킬이 붙는다. 나머지도 그대로 보인다', () => {
    const s = snap(plan, event);
    expect(s.event!.choices.map((c) => [c.label, c.planned?.skills])).toEqual([
      ['둘째', ['외장 탱크 Lv2']],
      ['첫째', undefined],
    ]);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    render(<OverlayView snap={s} clickThrough={false} />);
    expect(screen.getAllByText(m.planned.mark)).toHaveLength(1);
    expect(screen.getByText('첫째')).toBeTruthy();
  });

  it('정한 것이 없으면 지금과 같은 값이다', () => {
    const s = snap(event);
    expect(s.event!.choices.map((c) => c.label)).toEqual(['첫째', '둘째']);
    expect(s.event!.choices.some((c) => 'planned' in c)).toBe(false);
    expect('missed' in s).toBe(false);
  });

  it('다른 선택지의 힌트가 오르면 놓친 스킬과 남은 기회를 알린다', () => {
    const s = snap(plan, event, {
      kind: 'hint',
      text: '좋은 출발의 힌트 Lv이 올랐다',
      key: 'hint:e1:1',
    });
    expect(s.missed).toEqual([{ name: '외장 탱크', sure: true, left: [] }]);
    render(<OverlayView snap={s} clickThrough={false} />);
    const box = screen.getByRole('region', { name: m.planned.missed });
    fireEvent.click(screen.getByRole('button', { name: `${m.planned.missed} 1개` }));
    expect(box.textContent).toContain('외장 탱크');
    expect(box.textContent).toContain(m.planned.noneLeft);
  });

  it('불러오기: 인자작 덱만 정한 선택지를 담고, 본육성 덱은 비우고, 가계도는 그대로 둔다', () => {
    const deck = {
      trainee: null,
      mainDeck: [],
      factorDeck: ['30001'],
      eventChoices: [{ cardId: '30001', eventId: 'e1', choiceIndex: 1, skillIds: ['200762'] }],
    };
    expect(sourceChoices({ kind: 'factor' }, deck)).toEqual(deck.eventChoices);
    expect(sourceChoices({ kind: 'main' }, deck)).toEqual([]);
    expect(sourceChoices({ kind: 'plan', index: 0 }, deck)).toBeNull();
    expect(sourceChoices({ kind: 'factor' }, null)).toEqual([]);
  });
});
