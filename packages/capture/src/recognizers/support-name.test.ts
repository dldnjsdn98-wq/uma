import { describe, expect, it } from 'vitest';
import { createSupportNameIndex, crossCheck, nameKey, similarity } from './support-name.ts';

const LIST = [
  { id: '30001', name: '스페셜 위크', title: '[일본 최고의 무대를]' },
  { id: '30010', name: '토카이 테이오', title: '[꿈은 끝나지 않아!]' },
  { id: '30020', name: '토카이 테이오', title: '[불굴의 테이오 스텝]' },
  { id: '30030', name: '토카이 테이오', title: null },
  { id: '30040', name: '키타산 블랙', title: '[축제의 주역]' },
];
const idx = createSupportNameIndex(LIST);

describe('서포트 카드명 교차 확인(CAP-04)', () => {
  it('비교 키는 공백·괄호·문장부호를 지운다', () => {
    expect(nameKey(' [꿈은 끝나지 않아!] ')).toBe('꿈은끝나지않아');
    expect(similarity('스페셜위크', '스페셜위크')).toBe(1);
  });

  it('캐릭터 SSR이 하나면 이름만으로 정한다(OCR 한 글자 오독 허용)', () => {
    expect(idx.match(null, '스페셜 워크').id).toBe('30001');
    expect(idx.match('[일본 최고의 무대를]', '스페셜 위크')).toMatchObject({ id: '30001' });
  });

  it('같은 캐릭터의 다른 의상은 칭호로 가린다', () => {
    expect(idx.match('[불굴의 테이오 스탭]', '토카이 테이오').id).toBe('30020');
    expect(idx.match('[꿈은 끝나지 않아]', '토카이 테이오').id).toBe('30010');
  });

  it('칭호를 못 읽으면 캐릭터 후보만 돌려준다', () => {
    const m = idx.match(null, '토카이 테이오');
    expect(m.id).toBeNull();
    expect(m.character.sort()).toEqual(['30010', '30020', '30030']);
    expect(idx.match('###', '토카이 테이오').id).toBeNull();
  });

  it('이름 없이 칭호만으로도 확실하면 정하고, 이름이 다른 카드의 칭호와 충돌하면 정하지 않는다', () => {
    expect(idx.match('[축제의 주역]', null).id).toBe('30040');
    expect(idx.match('[축제', null).id).toBeNull();
    expect(idx.match('[축제의 주역]', '스페셜 위크').id).toBeNull();
    expect(idx.match(null, '전혀 없는 이름').id).toBeNull();
  });

  it('여러 줄(칭호·이름 위치 모름): 줄 쌍을 모두 맞춰 정한다', () => {
    expect(idx.matchLines(['RANK 별명', '[불굴의 테이오 스텝]', '토카이 테이오']).id).toBe('30020');
    expect(idx.matchLines(['토카이 테이오', '[꿈은 끝나지 않아!]']).id).toBe('30010');
    expect(idx.matchLines(['키타산 블랙']).id).toBe('30040');
    const m = idx.matchLines(['토카이 테이오', 'Lv.50']);
    expect(m.id).toBeNull();
    expect(m.character).toHaveLength(3);
    expect(idx.matchLines([]).id).toBeNull();
  });

  it('여러 줄이 서로 다른 카드를 가리키면, 잡음 줄이 섞여 있어도 정하지 않는다(D311)', () => {
    const two = createSupportNameIndex([
      { id: 'A', name: '스페셜 위크', title: '[꿈은 이루어진다]' },
      { id: 'B', name: '골드 쉽', title: '[불침함의 출항]' },
    ]);
    expect(two.matchLines(['[꿈은 이루어진다]', '골드 쉽'])).toMatchObject({ id: null });
    expect(two.matchLines(['[꿈은 이루어진다]', '골드 쉽', 'Lv 50'])).toMatchObject({ id: null });
    expect(two.matchLines(['[불침함의 출항]', '골드 쉽', 'Lv 50']).id).toBe('B');
  });

  it('그림 대조와 합치기: 같음·바로잡음·좁힘·그대로', () => {
    const orb = [
      { id: '30010', count: 30 },
      { id: '30020', count: 18 },
      { id: '30001', count: 6 },
    ];
    expect(crossCheck(orb, idx.match('[꿈은 끝나지 않아!]', '토카이 테이오'))).toEqual({
      id: '30010',
      source: 'both',
    });
    expect(crossCheck(orb, idx.match('[불굴의 테이오 스텝]', '토카이 테이오'))).toEqual({
      id: '30020',
      source: 'text',
    });
    // 그림은 다른 캐릭터를 1위로, 글자는 캐릭터만: 그 캐릭터의 그림 후보로 좁힌다
    const wrong = [
      { id: '30001', count: 22 },
      { id: '30020', count: 12 },
    ];
    expect(crossCheck(wrong, idx.match(null, '토카이 테이오'))).toEqual({
      id: '30020',
      source: 'narrowed',
    });
    expect(crossCheck(orb, null)).toEqual({ id: '30010', source: 'orb' });
    expect(crossCheck([], idx.match(null, '키타산 블랙'))).toEqual({ id: '30040', source: 'text' });
    expect(crossCheck([], null)).toBeNull();
  });
});
