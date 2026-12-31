/** 인벤에 없는 선택지 없는 이벤트를 GameTora 카드 페이지에서 고르는 규칙(네트워크 없음) */
import { describe, expect, it } from 'vitest';
import {
  parseCardPage,
  planChoiceless,
  rewardLine,
  type GtEvents,
  type GtNames,
} from '../src/collect/choiceless-events';
import { normalizeEvents } from '../src/collect/inven/normalize';

const names: GtNames = {
  owner: '옥좌에 모인 자들',
  skill: (id) => ({ 202092: '투쟁심', 200283: '내향적인 성격' })[id],
  character: (id) => ({ 9005: '안심자와 사사미' })[id],
};
const one = (n: string, ...r: GtEvents[string][number]['c'][number]['r']) => ({
  n,
  c: [{ o: '', r }],
});
const have = (...titles: string[]) =>
  normalizeEvents(
    titles.map((name) => ({
      name,
      content: ['<div class="word">(선택지 없음)</div><div class="reward"><div>파워+5</div></div>'],
    })),
    's',
    '30067',
  );
const SPEED = { t: 'sp', v: '+5' };

describe('GameTora 보상 → 인벤 문구', () => {
  it.each([
    [{ t: '5s', v: '+5' }, '모든 파라미터+5'],
    [{ t: 'rs', v: '+10', d: 1 }, '파라미터 1개+10'],
    [{ t: 'me', v: '+4' }, '체력 최대치+4'],
    [{ t: 'mo', v: '+1', d: null, r: true }, '랜덤으로 컨디션+1'],
    [{ t: 'bo', v: '+5' }, '옥좌에 모인 자들의 우정도+5'],
    [{ t: 'bo', v: '+5', d: 9005 }, '안심자와 사사미의 우정도+5'],
    [{ t: 'sk', v: '+1', d: 202092 }, '투쟁심{202092} 힌트 LV+1'],
    [{ t: 'sg', v: null, d: 200283 }, '내향적인 성격{200283} 획득'],
    [{ t: 'se', v: null, d: 101 }, '『정열 존: 옥좌에 모인 자들』 획득'],
    [{ t: 'se', v: null, d: 7, r: true }, '랜덤으로 『수완가』 획득'],
    [{ t: 'he', v: null, d: 2 }, '『땡땡이 기질』 해소'],
    [{ t: 'ds' }, '옥좌에 모인 자들과 외출 가능'],
    [{ t: 'di' }, '또는'],
  ])('%j', (reward, line) => {
    expect(rewardLine(reward, names)).toBe(line);
  });

  it.each([
    [{ t: '새 부호', v: '+5' }],
    [{ t: 'se', v: null, d: 999 }],
    [{ t: 'sk', v: '+1', d: 1 }],
    [{ t: 'sk', v: '+1/+3', d: 202092 }],
    [{ t: 'sr', v: null, d: [{ v: '+1', d: 202092 }] }],
  ])('모르는 것은 추측하지 않는다: %j', (reward) => {
    expect(() => rewardLine(reward, names)).toThrow('모르는 보상');
  });
});

describe('더할 이벤트 고르기', () => {
  it('인벤에 없는 선택지 없는 이벤트만, 연속 이벤트에는 단계를 붙여 더한다', () => {
    const ko: GtEvents = {
      random: [
        one('있는  이벤트!', SPEED),
        {
          n: '고르는 것',
          c: [
            { o: 'A', r: [SPEED] },
            { o: 'B', r: [] },
          ],
        },
        one('보기만 해도 힘이 나도록', SPEED),
        one('새 이벤트', SPEED, { t: 'ds' }),
      ],
      arrows: [one('첫째', SPEED), one('둘째', SPEED)],
    };
    const plan = planChoiceless(
      ko,
      { random: [one('a'), one('b'), one('c'), one('新')], arrows: [one('一'), one('二')] },
      have('있는 이벤트', '① 첫째', '(스페와 외출) 보기만 해도 힘이 나도록'),
      names,
    );
    expect(plan).toEqual({
      add: [
        {
          nameKo: '새 이벤트',
          nameJa: '新',
          rewards: ['스피드+5', '옥좌에 모인 자들과 외출 가능'],
        },
        { nameKo: '② 둘째', nameJa: '二', rewards: ['스피드+5'] },
      ],
      hold: [],
    });
  });

  it('하나뿐인 연속 이벤트에는 인벤처럼 단계를 붙이지 않는다', () => {
    const plan = planChoiceless({ arrows: [one('홍옥의 서약', SPEED)] }, {}, [], names);
    expect(plan.add.map((x) => x.nameKo)).toEqual(['홍옥의 서약']);
  });

  it('번역이 다른 같은 이벤트일 수 있거나 뜻을 모르면 더하지 않고 알린다', () => {
    const ja = { arrows: [one('歩くような速さで')] };
    expect(
      planChoiceless(
        { arrows: [one('걷는 속도로', SPEED)] },
        ja,
        have('걷는 정도의 속도로'),
        names,
      ),
    ).toEqual({
      add: [],
      hold: [
        '"걷는 속도로"(歩くような速さで): 제목만 다른 같은 이벤트일 수 있음("걷는 정도의 속도로")',
      ],
    });
    const unsure = { random: [one('모름', { t: 'zz' }), one('のんびり', SPEED), one('빈 것')] };
    expect(planChoiceless(unsure, {}, [], names)).toEqual({
      add: [],
      hold: [
        '"모름"(): 모르는 보상 {"t":"zz"}',
        '"のんびり"(): 한국어 이름이 없음',
        '"빈 것"(): 보상이 적혀 있지 않음',
      ],
    });
  });
});

it('카드 페이지에서 한국어·일본어 이벤트를 읽는다', () => {
  const page = (eventData: unknown) =>
    `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { eventData } } })}</script></html>`;
  expect(parseCardPage(page({ ko: '{"random":[]}', ja: '{"arrows":[]}' }))).toEqual({
    ko: { random: [] },
    ja: { arrows: [] },
  });
  expect(() => parseCardPage(page(null))).toThrow('이벤트 자료를 못 찾음');
});
