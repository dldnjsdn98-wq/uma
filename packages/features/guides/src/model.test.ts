import { describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import type { Competition, GuideFile } from '@uma/schema/data';
import {
  deckRequest,
  defaultEvent,
  eventOptions,
  filterItems,
  goalRequest,
  guideItems,
  paceOptions,
  requiredSkillIds,
  searchTargets,
  type GuideItem,
} from './model.ts';
import { m } from './messages.ts';
import { hasTargets, itemTargets } from '@uma/domain/guides';

const client = createDataClient({ fetchJson: readFromDirectory() });
const guides = await client.guides('cm39');
const items = guideItems(guides);
const targets = (i: GuideItem) => searchTargets(i, i.runner?.name ?? null, m.paces[i.group.pace]);

describe('현행 공략 2종(cm39)이 데이터로 보인다', () => {
  it('주자 3명 + 주자 한정 없는 선행 공략', () => {
    expect(items.map((i) => i.id)).toEqual([
      'cm39/campaign:100202',
      'cm39/campaign:106601',
      'cm39/campaign:113301',
      'cm39/revision-6191261:group-leader',
    ]);
    const chrono = items[2]!;
    expect(chrono.group.pace).toBe('2');
    expect(chrono.presets.map((p) => p.id)).toEqual(['guide', 'fine']);
    expect(items[3]!.presets).toHaveLength(4);
  });
  it('각질 필터에 대도주와 선행이 모두 있다(현행 마크업 버그 수정)', () => {
    expect(paceOptions(items)).toEqual(['all', 'escape', '2']);
    const escape = filterItems(items, { query: '', pace: 'escape' }, targets);
    expect(escape.map((i) => i.runner?.name)).toEqual(['수영복 사일런스 스즈카', '트윈 터보']);
    const leader = filterItems(items, { query: '', pace: '2' }, targets);
    expect(leader.map((i) => i.id)).toEqual([
      'cm39/campaign:113301',
      'cm39/revision-6191261:group-leader',
    ]);
  });
  it('검색: 주자 이름·각질·필수 스킬·초성', () => {
    const q = (query: string) =>
      filterItems(items, { query, pace: 'all' }, targets).map((i) => i.id);
    expect(q('트윈')).toEqual(['cm39/campaign:106601']);
    expect(q('대도주')).toEqual(['cm39/campaign:100202', 'cm39/campaign:106601']);
    expect(q('우마무스메 애호가')).toEqual([
      'cm39/campaign:113301',
      'cm39/revision-6191261:group-leader',
    ]);
    expect(q('ㅌㅇㅌㅂ')).toEqual(['cm39/campaign:106601']);
    expect(q('교묘한 스텝')).toEqual(['cm39/revision-6191261:group-leader']);
    expect(filterItems(items, { query: '트윈', pace: '2' }, targets)).toEqual([]);
  });
});

describe('목표·덱 요청(intent payload)', () => {
  const suzuka = items[0]!;
  const revision = items[3]!;
  it('goal.setActive: 대회 + 각질 + 필수 스킬 id', () => {
    expect(goalRequest(suzuka, '이름')).toEqual({
      race: { kind: 'competition', competitionId: 'cm39' },
      pace: 'escape',
      name: '이름',
      required: ['201262', '200452', '210052', '201601'],
    });
    expect(goalRequest(revision, 'x').required).toEqual([]);
  });
  it('id를 못 맞춘 스킬은 지정에서 뺀다', () => {
    const item: GuideItem = {
      ...suzuka,
      group: {
        ...suzuka.group,
        required: [
          { id: null, name: '없음' },
          { id: '1', name: 'a' },
          { id: '1', name: 'a' },
        ],
      },
    };
    expect(requiredSkillIds(item)).toEqual(['1']);
  });
  it('deck.designFor: 주자 + 필수 → 편성 목표 → 추천 순서, 중복 없음', () => {
    const r = deckRequest(suzuka, null, null)!;
    expect(r.cardId).toBe('100202');
    expect(r.targetSkills!.slice(0, 4)).toEqual(['201262', '200452', '210052', '201601']);
    expect(new Set(r.targetSkills).size).toBe(r.targetSkills!.length);
    const preset = revision.presets[0]!;
    const rr = deckRequest(revision, preset, '113301')!;
    expect(rr.cardId).toBe('113301');
    expect(rr.targetSkills!.slice(0, 4)).toEqual(preset.targets.map((t) => t.id));
  });
  it('주자 없는 공략은 현재 목표의 주자가 없으면 덱으로 보낼 수 없다', () => {
    expect(deckRequest(revision, null, null)).toBeNull();
  });
});

describe('대회 선택', () => {
  const comp = (id: string, krDate: string, endKr: string) =>
    ({ id, name: id, dates: { krDate, krEstimated: null, jpDate: null }, endKr }) as Competition;
  const comps = [comp('a', '2026-11-13', '2026-11-19'), comp('b', '2026-12-20', '2026-12-26')];
  const g = (eventId: string) => ({ eventId }) as Pick<GuideFile, 'eventId'>;
  it('공략이 있는 대회만 최신순, 종료 표시', () => {
    const opts = eventOptions([g('a'), g('b'), g('a'), g('zz')], comps, '2026-12-10');
    expect(opts.map((o) => [o.id, o.ended])).toEqual([
      ['b', false],
      ['a', true],
      ['zz', false],
    ]);
  });
  it('기본: 끝나지 않은 가장 가까운 대회, 없으면 가장 최근', () => {
    expect(defaultEvent(eventOptions([g('a'), g('b')], comps, '2026-12-10'))).toBe('b');
    expect(defaultEvent(eventOptions([g('a')], comps, '2026-12-10'))).toBe('a');
    expect(defaultEvent([])).toBeNull();
  });
});

describe('GuideFile v3', () => {
  it('현행 cm39 공략은 v3로 읽히고 목표 값은 비어 있다', async () => {
    const guides = await client.guides('cm39');
    expect(guides.every((g) => g.schemaVersion === 3)).toBe(true);
    expect(guideItems(guides).map(itemTargets).some(hasTargets)).toBe(false);
  });
});
