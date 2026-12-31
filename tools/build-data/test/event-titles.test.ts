/** 이벤트명 보정(D200): 게임 이름으로 고치되 id는 그대로 */
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TrainingEventsFile, TrainingEventTitlesFile } from '@uma/schema/data';
import { normalizeEvents } from '../src/collect/inven/normalize';
import { applyTitleOverrides, type TitleOverride } from '../src/collect/inven/overrides';
import { GENERATED } from '../src/paths';
import { readJson } from '../src/util';

const FROM = '레전드급 회식!?';
const TO = '전설급 회식!?';
/** 제목을 고치기 전부터 저장된 기록이 쓰던 id */
const ID = 's30241-f9c63e08';
const override: TitleOverride = {
  kind: 'support',
  ownerId: '30241',
  from: FROM,
  to: TO,
  reason: 'D200',
  checkedAt: '2026-12-24',
};
const events = (...names: string[]) =>
  normalizeEvents(
    names.map((name) => ({ name, content: [] })),
    's',
    '30241',
  );

describe('이벤트명 보정', () => {
  it.each([FROM, TO])('인벤에 어느 이름(%s)으로 있어도 게임 이름과 처음 id가 된다', (name) => {
    const used = new Set<TitleOverride>();
    const out = applyTitleOverrides(
      events(name, '옛 배움터'),
      'support',
      '30241',
      [override],
      used,
    );
    expect(out.map((e) => [e.id, e.nameKo])).toEqual([
      [ID, TO],
      [events('옛 배움터')[0]!.id, '옛 배움터'],
    ]);
    expect(used.has(override)).toBe(true);
  });
  it('다른 카드의 이벤트는 건드리지 않는다', () => {
    const used = new Set<TitleOverride>();
    const list = events(FROM);
    expect(applyTitleOverrides(list, 'support', '30067', [override], used)).toBe(list);
    expect(used.size).toBe(0);
  });
  it('생성 데이터와 제목 색인', () => {
    const file = readJson<TrainingEventsFile>(path.join(GENERATED, 'events/support/30241.json'));
    const event = file.items.find((e) => e.id === ID)!;
    expect(event.nameKo).toBe(TO);
    expect(event.choices.map((c) => c.label)).toEqual([
      '세인트 라이트에게 말을 건다',
      '스피드 심볼리에게 말을 건다',
      '하이세이코에게 말을 건다',
    ]);
    const titles = readJson<TrainingEventTitlesFile>(path.join(GENERATED, 'events/titles.json'));
    expect(titles.items.find((t) => t.id === ID)?.nameKo).toBe(TO);
    expect(titles.items.filter((t) => t.nameKo.includes('레전드급'))).toEqual([]);
  });
});
