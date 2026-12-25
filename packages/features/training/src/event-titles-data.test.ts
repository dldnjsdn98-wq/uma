import { readFileSync } from 'node:fs';
import {
  buildEventIndex,
  buildTitleLookup,
  distinctEvents,
  replay,
  variesByCard,
} from '@uma/domain/training';
import { TrainingEventsFile, TrainingEventTitlesFile } from '@uma/schema/data';
import { describe, expect, it } from 'vitest';
import raw from '../../../data/generated/events/titles.json';

const file = TrainingEventTitlesFile.parse(raw);
const lookup = buildTitleLookup(file.items);

describe('이벤트 제목 색인(덱을 모를 때 대조)', () => {
  it('실기기에서 덱이 비어 0건이던 제목의 서포트를 찾는다', () => {
    expect(lookup('매끈매끈. 탱글탱글.')).toEqual([{ kind: 'support', id: '20077' }]);
    expect(lookup('이성의 식 VS 난폭의 식')).toEqual([{ kind: 'support', id: '30032' }]);
    // OCR이 문장 부호·한두 글자를 틀려도
    expect(lookup('이성의 식 VS 난폭의 시')).toEqual([{ kind: 'support', id: '30032' }]);
  });

  it('트레이닝 이름·칠판 글씨 같은 잡글은 아무것도 고르지 않는다', () => {
    expect(lookup('독서 feshouhere')).toEqual([]);
    expect(lookup('')).toEqual([]);
  });

  it('여러 카드에 있는 같은 제목은 내용이 같은 것끼리 하나로 센다(D112)', () => {
    const find = (title: string) => {
      const owners = lookup(title);
      const events = distinctEvents(
        owners.map((o) => {
          const url = new URL(
            `../../../data/generated/events/${o.kind}/${o.id}.json`,
            import.meta.url,
          );
          const f = TrainingEventsFile.parse(JSON.parse(readFileSync(url, 'utf8')));
          return f.items.find((e) => e.id === o.eventId)!;
        }),
      );
      const index = buildEventIndex({ supports: [], shared: events });
      const s = replay([{ kind: 'event', key: 'e', at: 0, seq: 1, title, choices: [] }], {
        events: index,
      });
      return { owners: owners.length, kinds: events.length, index, current: s.current! };
    };
    const same = find('프린세스, 도주!');
    expect([same.owners, same.kinds, same.current.sure]).toEqual([4, 1, true]);
    expect(same.index.byId(same.current.eventId!)!.event.choices.map((c) => c.label)).toEqual([
      '다음은 술래 교대!',
      '핸디캡을 좀 주는 게 어때?',
    ]);
    // 한 장만 결과가 다르다: 많은 쪽을 보이되 확실하다고 하지 않는다
    const near = find('꽃집에서의 1페이지');
    expect([near.owners, near.kinds, near.current.sure]).toEqual([6, 2, undefined]);
    expect(near.current.eventId).not.toContain('30081');
    expect(variesByCard(near.index, near.index.byId(near.current.eventId!)!)).toBe(true);
    expect(variesByCard(same.index, same.index.byId(same.current.eventId!)!)).toBe(false);
    // 주인을 모르므로 남은 이벤트 목록에는 넣지 않는다
    expect(near.index.owners).toEqual([]);
    // 모든 육성마에게 있는 제목은 찾지 않는다
    expect(lookup('신년 포부')).toEqual([]);
  });

  it('id는 겹치지 않는다', () => {
    expect(new Set(file.items.map((i) => i.id)).size).toBe(file.items.length);
  });
});
