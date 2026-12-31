/** 인벤에 없는 이벤트 보충(D192) */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TrainingEventsFile, TrainingEventTitlesFile } from '@uma/schema/data';
import { GENERATED, SOURCES } from '../src/paths';
import { addExtraEvents } from '../src/steps/extra-events';
import { readJson } from '../src/util';

const read = <T>(f: string) => readJson<T>(path.join(GENERATED, 'events', f));
const NAME = '누구를 향한 환호성인가?';

describe('생성 데이터', () => {
  const file = read<TrainingEventsFile>('support/30241.json');
  it('선택지 없는 이벤트로 들어가고, 읽지 못한 문구만 원문으로 남는다', () => {
    const event = file.items.find((e) => e.nameKo === NAME);
    expect(event?.choices).toEqual([
      {
        index: 0,
        label: null,
        kind: 'none',
        outcomes: [
          {
            when: null,
            rewards: [
              { type: 'stat', stat: 'all', value: 5 },
              { type: 'bond', target: '전설을 구현한 자', value: 10 },
            ],
            raw: ['모든 지침 게이지+3'],
          },
        ],
      },
    ]);
    expect(file.meta.sources.map((s) => s.name)).toContain('GameTora 서포트 카드 이벤트');
  });
  it('육성마 이벤트도 더한다(스틸 인 러브)', () => {
    const event = read<TrainingEventsFile>('chara/109701.json').items.find(
      (e) => e.nameKo === 'Still Dreaming',
    );
    expect(event?.choices.map((c) => [c.kind, c.outcomes[0]!.rewards])).toEqual([
      ['none', [{ type: 'stat', stat: 'power', value: 5 }]],
    ]);
  });
  it('덱을 모를 때 쓰는 제목 색인에도 있다', () => {
    const titles = read<TrainingEventTitlesFile>('titles.json').items;
    const ownersOf = (name: string) =>
      titles.filter((t) => t.nameKo === name).map((t) => `${t.owner} ${t.ownerId}`);
    expect(ownersOf(NAME)).toEqual(['support 30241']);
    expect(ownersOf('Still Dreaming')).toEqual(['chara 109701']);
  });
});

describe('그룹 카드의 선택지 없는 이벤트', () => {
  const extra = readJson<{ items: { kind: string; ownerId: string; nameKo: string }[] }>(
    path.join(SOURCES, 'training-events-extra.json'),
  ).items;
  const events = (id: string) => read<TrainingEventsFile>(`support/${id}.json`).items;

  it('모두 선택지 없는 보통 이벤트로 들어간다(순서를 확인하지 못해 단계는 비운다)', () => {
    const added = extra.filter((x) => x.kind === 'support');
    expect(added).toHaveLength(17);
    for (const x of added) {
      const same = events(x.ownerId).filter((e) => e.nameKo === x.nameKo);
      expect(same, x.nameKo).toHaveLength(1);
      expect(same[0]!.step).toBeNull();
      expect(same[0]!.choices.map((c) => c.kind)).toEqual(['none']);
    }
  });
  it('인벤에 다른 제목으로 있는 이벤트는 넣지 않았다', () => {
    const names = new Set(extra.map((x) => x.nameKo));
    for (const n of ['전설급 회식!?', '걷는 속도로', '듬직한 선배', '동기, 키류인 트레이너'])
      expect(names.has(n), n).toBe(false);
  });
  it('스킬 힌트와 확률로 갈리는 결과를 읽는다', () => {
    const cross = events('30241').find((e) => e.nameKo === '교차하는 궤적')!;
    expect(cross.choices[0]!.outcomes[0]!.rewards).toContainEqual({
      type: 'skillHint',
      skillId: '202792',
      nameKo: '중반 달인',
      hintLv: 3,
    });
    const needle = events('30080').find((e) => e.nameKo === '모든 길은 세침으로 통한다')!;
    expect(needle.choices[0]!.outcomes.map((o) => o.when)).toEqual([null, '또는']);
  });
});

describe('보충 규칙', () => {
  const owner = () => ({
    kind: 'support' as const,
    file: structuredClone(read<TrainingEventsFile>('support/30241.json')),
  });
  const src = (nameKo: string, ownerId = '30241') => ({
    note: '',
    items: [
      {
        kind: 'support',
        ownerId,
        nameKo,
        rewards: ['스킬 Pt+5'],
        source: { name: 'x', url: 'https://example.com', checkedAt: '2026-12-24' },
        reason: 'x',
      },
    ],
  });
  it('이미 있는 이벤트거나 주인이 없으면 멈춘다', () => {
    expect(() => addExtraEvents([owner()], src('옛 배움터'))).toThrow('인벤에도 있음');
    expect(() => addExtraEvents([owner()], src('옛배움터!'))).toThrow('인벤에도 있음');
    expect(() => addExtraEvents([owner()], src('새 이벤트', '1'))).toThrow('이벤트 파일이 없음');
  });
});
