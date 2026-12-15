import { buildTitleLookup } from '@uma/domain/training';
import { TrainingEventTitlesFile } from '@uma/schema/data';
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

  it('id는 겹치지 않는다', () => {
    expect(new Set(file.items.map((i) => i.id)).size).toBe(file.items.length);
  });
});
