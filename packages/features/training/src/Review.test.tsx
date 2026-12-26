// @vitest-environment jsdom
/** [힌트 추가]와 확인 필요의 스킬 목록(D243) */
import { act, cleanup, render, screen } from '@testing-library/preact';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('./state.ts', async () => {
  const { signal } = await import('@preact/signals');
  const { replay } = await import('@uma/domain/training');
  return {
    state: signal(
      replay([
        { kind: 'deck', deck: { supports: ['30001'] }, key: 'd', seq: 1, at: 0 },
      ] as Parameters<typeof replay>[0]),
    ),
  };
});
vi.mock('./data.ts', async () => {
  const { signal } = await import('@preact/signals');
  return {
    deckEvents: signal(null),
    names: signal(null),
    skills: signal(null),
    tiers: signal(null),
  };
});
const { buildEventIndex } = await import('@uma/domain/training');
const data = (await import('./data.ts')) as unknown as Record<
  'deckEvents' | 'skills' | 'tiers',
  { value: unknown }
>;
const { SkillPickDialog } = await import('./Review.tsx');
afterEach(cleanup);

it('덱 이벤트의 스킬을 앞에 두고 나머지 스킬도 고를 수 있다. 자료가 늦게 와도 채운다(D243)', () => {
  const skill = (id: string, name: string, cost: number | null, inherited = false) => ({
    id,
    name,
    cost,
    inherited,
    localized: true,
  });
  const list = [
    skill('1', '추입 직선○', 100),
    skill('2', '외장 탱크', 180),
    skill('3', '고유 스킬', null),
    skill('4', '계승 스킬', null, true),
  ];
  const names = () => screen.queryAllByRole('option').map((o) => o.textContent);
  render(<SkillPickDialog open onClose={() => {}} onPick={() => {}} />);
  expect(names()).toEqual([]);
  act(() => {
    data.tiers.value = { all: list, byId: (id: string) => list.find((s) => s.id === id) };
    data.skills.value = { byId: (id: string) => list.find((s) => s.id === id) };
  });
  // 비용이 없는 고유 스킬은 힌트로 받지 않는다
  expect(names()).toEqual(['추입 직선○', '외장 탱크', '계승 스킬']);
  const hint = { type: 'skillHint', skillId: '2', skillName: '외장 탱크', hintLv: 1 };
  const event = {
    id: 'e1',
    nameKo: '이벤트',
    step: null,
    condition: null,
    choices: [
      { index: 0, label: null, kind: 'choice', outcomes: [{ when: null, rewards: [hint] }] },
    ],
  };
  act(() => {
    data.deckEvents.value = {
      index: buildEventIndex({
        supports: [{ id: '30001', file: { items: [event] } as never }],
      }),
    };
  });
  expect(names()).toEqual(['외장 탱크', '추입 직선○', '계승 스킬']);
});
