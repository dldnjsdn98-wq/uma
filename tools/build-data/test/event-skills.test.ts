/**
 * T07: 한국 이벤트(인벤)에 나오는 스킬이 서포트 hintSkills·eventSkills에서 빠지지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Support, TrainingEventsFile } from '@uma/schema/data';
import { GENERATED } from '../src/paths';
import { eventRewardSkills, mergeEventSkills, missingEventSkills } from '../src/steps/event-skills';

const reward = (skillId: string | null, type: 'skillHint' | 'skill' = 'skillHint') =>
  type === 'skillHint' ? { type, skillId, nameKo: 'x', hintLv: 1 } : { type, skillId, nameKo: 'x' };
const eventsFile = (...rewards: ReturnType<typeof reward>[]) =>
  ({
    items: [
      { choices: [{ outcomes: [{ rewards: [...rewards, { type: 'skillPt', value: 10 }] }] }] },
    ],
  }) as unknown as TrainingEventsFile;
const support = (id: string, hintSkills: string[], eventSkills: string[]) =>
  ({ id, hintSkills, eventSkills }) as unknown as Support;

describe('mergeEventSkills', () => {
  it('hint/event 어디에도 없는 이벤트 스킬만 eventSkills에 정렬해 합친다', () => {
    const s = support('1', ['200010'], ['200050']);
    const events = new Map([
      [
        '1',
        eventsFile(reward('200030'), reward('200010'), reward('200020', 'skill'), reward(null)),
      ],
    ]);
    const merged = mergeEventSkills([s], events, new Set(['200010', '200020', '200030', '200050']));
    expect(merged).toEqual([{ supportId: '1', added: ['200020', '200030'] }]);
    expect(s.eventSkills).toEqual(['200020', '200030', '200050']);
    expect(s.hintSkills).toEqual(['200010']);
    expect(missingEventSkills([s], events, new Set(['200020', '200030']))).toEqual([]);
  });

  it('스킬 인덱스에 없는 id와 이벤트 파일 없는 카드는 건드리지 않는다', () => {
    const s = support('1', [], []);
    const other = support('2', [], []);
    const events = new Map([['1', eventsFile(reward('999999'))]]);
    expect(mergeEventSkills([s, other], events, new Set())).toEqual([]);
    expect(s.eventSkills).toEqual([]);
  });

  it('missingEventSkills는 빠진 항목을 "id(스킬·스킬)"로 나열한다', () => {
    const s = support('30266', [], []);
    const events = new Map([['30266', eventsFile(reward('203112'), reward('200721'))]]);
    expect(eventRewardSkills(events.get('30266')!)).toEqual(['200721', '203112']);
    expect(missingEventSkills([s], events, new Set(['200721', '203112']))).toEqual([
      '30266(200721·203112)',
    ]);
  });
});

describe('생성 데이터 회귀(T07 보고 사례)', () => {
  const read = <T>(rel: string): T =>
    JSON.parse(fs.readFileSync(path.join(GENERATED, rel), 'utf8')) as T;
  const supports = new Map(read<{ items: Support[] }>('supports.json').items.map((s) => [s.id, s]));
  const cases: [string, string[]][] = [
    ['30264', ['200362', '202721', '203502']],
    ['30265', ['202082', '202612']],
    ['30266', ['200721', '203112']],
    ['10132', ['200362']],
    ['10133', ['202082']],
    ['10134', ['203112']],
    ['30180', ['200332']],
    ['30221', ['201351']],
    ['30252', ['202462']],
    ['30258', ['200472']],
  ];
  it.each(cases)('%s 이벤트 스킬이 hint/event 목록에 있다', (id, skills) => {
    const s = supports.get(id)!;
    const have = new Set([...s.hintSkills, ...s.eventSkills]);
    for (const k of skills) expect(have.has(k), `${id} ${k}`).toBe(true);
  });

  it('모든 서포트 이벤트 파일의 스킬이 hint/event 목록에 있다', () => {
    const skillIds = new Set(
      read<{ items: { id: string }[] }>('skills/index.json').items.map((s) => s.id),
    );
    const dir = path.join(GENERATED, 'events/support');
    const events = new Map(
      fs
        .readdirSync(dir)
        .map((f) => [f.replace(/\.json$/, ''), read<TrainingEventsFile>(`events/support/${f}`)]),
    );
    expect(events.size).toBeGreaterThan(400);
    expect(missingEventSkills([...supports.values()], events, skillIds)).toEqual([]);
  });

  it('보충 출처를 supports.json meta.notes에 남긴다', () => {
    const notes = read<{ meta: { notes: string[] } }>('supports.json').meta.notes;
    expect(
      notes.some((n) => n.startsWith('eventSkills 보충') && n.includes('30266(200721·203112)')),
    ).toBe(true);
  });
});
