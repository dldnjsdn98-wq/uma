import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applySkillIdOverrides,
  EventOverridesFile,
  type SkillIdOverride,
} from '../src/collect/inven/overrides';
import { KR_EVENTS_DIR } from '../src/collect/inven/index';
import { readJson } from '../src/util';
import { EventChoice, TrainingEvent } from '@uma/schema/data';
import { decodeEntities, textOf } from '../src/collect/inven/html';
import { parseChoiceHtml, parseRewardLine, splitStep } from '../src/collect/inven/reward-parser';
import {
  eventKey,
  fillJpHints,
  legacyEventSummaries,
  linkJpRefs,
  linkJpRefsDetailed,
  normalizeEvents,
  resolveSkillNames,
  splitCommon,
} from '../src/collect/inven/normalize';
import type { KrEventsSource } from '../src/collect/inven/types';
import { withCatalogSkillNames } from '../src/steps/training-events';
import { parseInvenList } from '../src/collect/inven/list';
import { checkOwner, checkSkill } from '../src/collect/inven/id-check';

const skill = (id: string, name: string) =>
  `<a data-uma-skill-code="${id}" href="https://uma.inven.co.kr/db/skill/${id}" target="_BLANK">${name}</a>`;
const choice = (word: string, ...lines: string[]) =>
  `<div class="word">${word}</div><div class="reward">${lines.map((l) => (l.startsWith('<div') ? l : `<div>${l}</div>`)).join('')}</div>`;
const rewards = (line: string) => parseRewardLine(line).rewards;

describe('보상 줄 파서: 스탯·체력·컨디션·스킬 Pt', () => {
  it.each([
    ['스피드+10', { type: 'stat', stat: 'speed', value: 10 }],
    ['스태미나+5', { type: 'stat', stat: 'stamina', value: 5 }],
    ['파워+15', { type: 'stat', stat: 'power', value: 15 }],
    ['근성+20', { type: 'stat', stat: 'guts', value: 20 }],
    ['지능+5', { type: 'stat', stat: 'wit', value: 5 }],
    ['스피드-5', { type: 'stat', stat: 'speed', value: -5 }],
    ['모든 파라미터+8', { type: 'stat', stat: 'all', value: 8 }],
    ['모든 파라미터-15', { type: 'stat', stat: 'all', value: -15 }],
    ['파라미터 1개+10', { type: 'stat', stat: 'random', count: 1, value: 10 }],
    ['파라미터 2개-10', { type: 'stat', stat: 'random', count: 2, value: -10 }],
    ['파라미터 1개+5~8', { type: 'stat', stat: 'random', count: 1, value: 5, max: 8 }],
    ['직전에 한 트레이닝에 따른 파라미터-5', { type: 'stat', stat: 'lastTrained', value: -5 }],
    ['체력+30', { type: 'energy', value: 30 }],
    ['체력-30~-5', { type: 'energy', value: -30, max: -5 }],
    ['최대 체력+4', { type: 'maxEnergy', value: 4 }],
    ['컨디션+1', { type: 'mood', value: 1 }],
    ['컨디션-3', { type: 'mood', value: -3 }],
    ['컨디션 상승', { type: 'mood', value: 1 }],
    ['스킬 Pt+35', { type: 'skillPt', value: 35 }],
    ['스킬 Pt+20~45', { type: 'skillPt', value: 20, max: 45 }],
  ])('%s', (line, want) => {
    expect(rewards(line)).toEqual([want]);
  });

  it('class="red"(감소 표시) 줄도 같은 규칙', () => {
    const c = parseChoiceHtml(choice('x', '<div class="red">체력-5</div>'), 0).choice!;
    expect(c.outcomes[0]!.rewards).toEqual([{ type: 'energy', value: -5 }]);
  });
});

describe('보상 줄 파서: 힌트·스킬·상태·우정도', () => {
  it('스킬 힌트 LV+n → skillId(data-uma-skill-code)·hintLv', () => {
    expect(rewards(`${skill('201382', '선입 직선○')} 힌트 LV+2`)).toEqual([
      { type: 'skillHint', skillId: '201382', nameKo: '선입 직선○', hintLv: 2 },
    ]);
  });
  it('"A 또는 B 힌트 LV+1" → 두 후보, random', () => {
    expect(
      rewards(`${skill('200352', '코너 회복○')} 또는 ${skill('200382', '직선 회복')} 힌트 LV+1`),
    ).toEqual([
      { type: 'skillHint', skillId: '200352', nameKo: '코너 회복○', hintLv: 1, random: true },
      { type: 'skillHint', skillId: '200382', nameKo: '직선 회복', hintLv: 1, random: true },
    ]);
  });
  it('스킬 링크 + 획득 → skill', () => {
    expect(rewards(`${skill('200352', '코너 회복○')} 획득`)).toEqual([
      { type: 'skill', skillId: '200352', nameKo: '코너 회복○' },
    ]);
  });
  it('링크 없는 랜덤 힌트 문구 → skillId null, hintLv null', () => {
    expect(rewards('랜덤으로 『마장 상태 및 출장 레이스장과 관계있는 스킬』 힌트 획득')).toEqual([
      {
        type: 'skillHint',
        skillId: null,
        nameKo: '마장 상태 및 출장 레이스장과 관계있는 스킬',
        hintLv: null,
        random: true,
      },
    ]);
  });
  it('『…』 획득 → 컨디션 상태, 랜덤·또는', () => {
    expect(rewards('『살찜 주의』 획득')).toEqual([
      { type: 'status', nameKo: '살찜 주의', gain: true },
    ]);
    expect(rewards('랜덤으로 『훈련 미숙』 또는 『훈련 능숙○』 획득')).toEqual([
      { type: 'status', nameKo: '훈련 미숙', gain: true, random: true },
      { type: 'status', nameKo: '훈련 능숙○', gain: true, random: true },
    ]);
    expect(rewards('『밤샘 습관』 해소')).toEqual([
      { type: 'status', nameKo: '밤샘 습관', gain: false },
    ]);
  });
  it('"○○의 우정도+n" → 대상·값', () => {
    expect(rewards('하루 우라라의 우정도+5')).toEqual([
      { type: 'bond', target: '하루 우라라', value: 5 },
    ]);
  });
  it('편성 서포트 카드 중 랜덤 n장의 우정도', () => {
    expect(rewards('편성 서포트 카드 중 랜덤으로 2장의 우정도+7')).toEqual([
      { type: 'bond', target: null, count: 2, random: true, value: 7 },
    ]);
  });
  it.each([
    ['체력 최대치+12', [{ type: 'maxEnergy', value: 12 }]],
    ['체력−10', [{ type: 'energy', value: -10 }]],
    ['스킬 pt+15', [{ type: 'skillPt', value: 15 }]],
    ['랜덤으로 컨디션+1', [{ type: 'mood', value: 1, random: true }]],
    ['랜덤하게 스킬 Pt+4', [{ type: 'skillPt', value: 4, random: true }]],
    ['컨디션 상승+2', [{ type: 'mood', value: 2 }]],
    ['메지로 라이언의 우정+5', [{ type: 'bond', target: '메지로 라이언', value: 5 }]],
    ['연속 이벤트 종료', [{ type: 'chainEnd' }]],
    ['2회차 이벤트가 발생하지 않음', [{ type: 'chainEnd' }]],
    ['효과 없음', []],
    ['상태 이상 1개 해소', [{ type: 'status', nameKo: '상태 이상', gain: false, count: 1 }]],
    [
      '정열 존: 전설을 구현한 자 획득',
      [{ type: 'status', nameKo: '정열 존: 전설을 구현한 자', gain: true }],
    ],
  ])('추가 규칙: %s', (line, want) => {
    expect(rewards(line)).toEqual(want);
  });
  it('같은 줄 분기 "꽝 : 컨디션-1"', () => {
    expect(parseRewardLine('꽝 : 컨디션-1')).toEqual({
      text: '꽝 : 컨디션-1',
      branch: '꽝',
      rewards: [{ type: 'mood', value: -1 }],
    });
  });
  it('"시나리오에 따른 NPC의 우정도" 아래 줄은 대상 세부(detail)', () => {
    const c = parseChoiceHtml(
      choice(
        '알겠어!',
        '시나리오에 따른 NPC의 우정도+5',
        'URA 아키카와 이사장',
        '아오하루 오토나시 기자',
      ),
      0,
    ).choice!;
    expect(c.outcomes[0]).toEqual({
      when: null,
      rewards: [
        {
          type: 'bond',
          target: '시나리오에 따른 NPC',
          value: 5,
          detail: ['URA 아키카와 이사장', '아오하루 오토나시 기자'],
        },
      ],
      raw: [],
    });
  });
  it('해석 못 하는 문구는 rewards 없이 text만', () => {
    const p = parseRewardLine('빅토리아 마일에 등장하는 베르시나가 대폭 강화');
    expect(p.rewards).toBeUndefined();
    expect(p.text).toBe('빅토리아 마일에 등장하는 베르시나가 대폭 강화');
  });
});

describe('선택지 파서: 분기·조건·선택지 없음', () => {
  it('(선택지 없음) → kind none, label null', () => {
    const { choice: c } = parseChoiceHtml(choice('(선택지 없음)', '체력+10', '컨디션+1'), 0);
    expect(c).toMatchObject({ index: 0, label: null, kind: 'none' });
    expect(c!.outcomes).toEqual([
      {
        when: null,
        rewards: [
          { type: 'energy', value: 10 },
          { type: 'mood', value: 1 },
        ],
        raw: [],
      },
    ]);
  });
  it('성공 시 / <br>실패 시 분기', () => {
    const { choice: c } = parseChoiceHtml(
      choice(
        '전부 다 먹어서 세계 일주하자!',
        '성공 시 :',
        '체력+30',
        '<br>실패 시 :',
        '체력+30',
        '<div class="red">스피드-5</div>',
        '『살찜 주의』 획득',
      ),
      1,
    );
    expect(c!.outcomes.map((o) => o.when)).toEqual(['성공 시', '실패 시']);
    expect(c!.outcomes[1]!.rewards).toContainEqual({ type: 'stat', stat: 'speed', value: -5 });
    expect(c!.outcomes[1]!.rewards).toContainEqual({
      type: 'status',
      nameKo: '살찜 주의',
      gain: true,
    });
  });
  it('G1 / G2~G3 / op / 공통 분기(레이스 결과)', () => {
    const { choice: c } = parseChoiceHtml(
      choice(
        '(선택지 1)',
        'G1 :',
        '파라미터 1개+10',
        '스킬 Pt+45',
        'G2~G3 :',
        '파라미터 1개+8',
        'op :',
        '스킬 Pt+30',
        '공통 :',
        '<div class="red">체력-15</div>',
      ),
      0,
    );
    expect(c!.outcomes.map((o) => o.when)).toEqual(['G1', 'G2~G3', 'op', '공통']);
    expect(c!.kind).toBe('choice');
  });
  it('"또는" 확률 분기', () => {
    const { choice: c } = parseChoiceHtml(
      choice(
        '오늘은 쉬고 또 열심히 하면 돼!',
        '<div class="red">컨디션-3</div>',
        '<br>또는',
        '체력+10',
        '『훈련 능숙○』 획득',
      ),
      0,
    );
    expect(c!.outcomes.map((o) => o.when)).toEqual([null, '또는']);
  });
  it('발생 조건 분기 라벨(7승 / 5~6승 / 4승 이하) → kind condition', () => {
    for (const w of [
      '7승',
      '5~6승',
      '4승 이하',
      '교토 경기장 3~4승',
      '도주 각질로 G1 7승 이상',
      '(이벤트①에서 1번째 선택지 선택)',
    ])
      expect(parseChoiceHtml(choice(w, '스피드+15'), 0).choice!.kind, w).toBe('condition');
    for (const w of ['(대체 어떤 싸움이 펼쳐질까…!?)', '선수 필승이지!', '(선택지 1)'])
      expect(parseChoiceHtml(choice(w, '스피드+15'), 0).choice!.kind, w).toBe('choice');
  });
  it('외출·육성 종료·다른 이벤트의 선택 결과로 갈리는 문구 → kind condition', () => {
    for (const label of [
      '(하야카와 타즈나와 외출 가능 시 클래식급 1월 전반에 발생)',
      '사타케 메이와 외출 가능 시 클래식급 1월 전반에 발생',
      '(팀 ＜시리우스＞와 첫 트레이닝 후 발생)',
      '(안심자와 사사미와 트레이닝 실패 시 랜덤으로 발생)',
      '사일런스 스즈카와 외출',
      '육성 종료 시 (인연 최대 미만)',
      '「맛있는 재난」 이벤트에서 1번째 선택지 선택',
      '「파도 소리에 삼켜져」,「시원한 바람을 찾아서」 이벤트에서 서로 다른 선택지 선택',
      '「① 이게 바로 부끄러움이네요」,「② 이럴 땐 역시 연습이에요」이벤트 중 1개만 성공',
      '팬 60,000명 미만',
      '컨디션 보통 이하',
      '컨디션 최상',
      '컨디션 양호 또는 보통',
      '(주니어급)',
      '4개 레이스 모두 우승',
      '호프풀 S, 아리마 기념, 텐노상 (봄) 우승',
      '12~13회',
      'G2, G3 레이스에서 3착',
      '트리플 티아라 달성 + 빅토리아 마일 우승 실패',
      '3승 (트리플 티아라 달성)',
    ])
      expect(parseChoiceHtml(choice(label, '체력+10'), 0).choice!.kind, label).toBe('condition');
    for (const label of [
      '(조용히 지켜보자)',
      '이대로 우승하자',
      '같이 외출하자',
      '외출은 다음에 하자',
      '목표 달성 축하해!',
      '1착 축하해!',
      '다음은 이벤트 레이스에서 3승이야',
    ])
      expect(parseChoiceHtml(choice(label, '체력+10'), 0).choice!.kind, label).toBe('choice');
  });
  it('커밋된 원본에 깨진 글자(U+FFFD)가 없다', () => {
    for (const kind of ['chara', 'support', 'common'])
      expect(
        JSON.stringify(readJson(path.join(KR_EVENTS_DIR, `${kind}.json`))).split('\uFFFD').length -
          1,
        kind,
      ).toBe(0);
  });
  it('커밋된 원본에서 한 이벤트에 선택지와 조건이 섞이지 않는다', () => {
    const mixed = ['chara', 'support', 'common'].flatMap((kind) => {
      const { items }: KrEventsSource = readJson(path.join(KR_EVENTS_DIR, `${kind}.json`));
      return items
        .flatMap((o) => o.events)
        .filter((e) => new Set(e.choices.map((c) => c.kind)).size > 1)
        .map((e) => e.nameKo);
    });
    // 선택지가 없을 때의 결과가 따로 있는 공통 이벤트 하나만 실제로 섞인다
    expect(mixed).toEqual(['좋은 표정이로다!']);
  });
  it('(이벤트 발생 조건) → 선택지가 아니라 condition 문구', () => {
    const p = parseChoiceHtml(
      choice(
        '(이벤트 발생 조건)',
        '아래 레이스에서 우승한 횟수에 따라 시니어급 12월 후반에 발생',
        '· 주니어급 : 한신 JF S',
      ),
      0,
    );
    expect(p.choice).toBeNull();
    expect(p.condition).toEqual([
      '아래 레이스에서 우승한 횟수에 따라 시니어급 12월 후반에 발생',
      '· 주니어급 : 한신 JF S',
    ]);
  });
  it('해석 못 한 줄은 그 분기의 raw로', () => {
    const { choice: c } = parseChoiceHtml(
      choice('전력을 다해 맞서자!', '근성+5', '빅토리아 마일에 등장하는 베르시나가 대폭 강화'),
      0,
    );
    expect(c!.outcomes[0]!.raw).toEqual(['빅토리아 마일에 등장하는 베르시나가 대폭 강화']);
    expect(EventChoice.safeParse(c).success).toBe(true);
  });
});

describe('엔티티·단계 번호', () => {
  it('HTML 엔티티 복원', () => {
    expect(decodeEntities('Let&#039;s Gorgeous Party♪')).toBe("Let's Gorgeous Party♪");
    expect(decodeEntities('『전력』&amp;『평범』 &#x27;a&#x27; &quot;b&quot;')).toBe(
      `『전력』&『평범』 'a' "b"`,
    );
    expect(textOf('또 특별한 &#039;일상&#039;을 보내자')).toBe("또 특별한 '일상'을 보내자");
  });
  it('선택지 문구의 엔티티도 복원', () => {
    expect(
      parseChoiceHtml(choice('또 특별한 &#039;일상&#039;을 보내자', '스태미나+10'), 0).choice!
        .label,
    ).toBe("또 특별한 '일상'을 보내자");
  });
  it('①②③ → step', () => {
    expect(splitStep('① 라이스짱이랑 힘낼게!')).toEqual({
      nameKo: '라이스짱이랑 힘낼게!',
      step: 1,
    });
    expect(splitStep('③ 모두의 응원으로 힘낼게!')).toEqual({
      nameKo: '모두의 응원으로 힘낼게!',
      step: 3,
    });
    expect(splitStep('우라랑☆시험공부')).toEqual({ nameKo: '우라랑☆시험공부', step: null });
  });
  it('"취재① : …"처럼 머리말에 붙은 번호도 step(이름은 화면 글자 그대로)', () => {
    expect(splitStep('취재② : 관찰, 혹은…')).toEqual({ nameKo: '취재② : 관찰, 혹은…', step: 2 });
    expect(splitStep('타카라즈카 기념 후에・키워드 ②').step).toBeNull();
  });
  it('이름에 남은 번호는 id를 바꾸지 않는다', () => {
    const [e] = normalizeEvents([{ name: '취재① : 취재, 그리고', content: [] }], 's', '30266');
    expect(e).toMatchObject({ id: 's30266-dfe94716', step: 1 });
  });
});

describe('정규화', () => {
  const raw = [
    { name: '① 라이스짱이랑 힘낼게!', content: [choice('(선택지 없음)', '체력+10')] },
    {
      name: '우라랑☆시험공부',
      content: [
        choice('리듬을 맞추면 외우기 쉬워', '체력+10', '지능+5'),
        choice('상이 있으면 의욕이 나지', '컨디션 상승', '지능+5'),
      ],
    },
    {
      name: 'Let&#039;s Party',
      content: [choice('(이벤트 발생 조건)', '시니어급 12월'), choice('7승', '스피드+15')],
    },
  ];
  it('TrainingEvent 스키마·안정 id·조건', () => {
    const ev = normalizeEvents(raw, 's', '30019');
    for (const e of ev) expect(TrainingEvent.safeParse(e).success).toBe(true);
    expect(ev[0]).toMatchObject({ nameKo: '라이스짱이랑 힘낼게!', step: 1 });
    expect(ev[0]!.id).toMatch(/^s30019-[0-9a-f]{8}$/);
    expect(normalizeEvents(raw, 's', '30019')[1]!.id).toBe(ev[1]!.id);
    expect(ev[2]).toMatchObject({ nameKo: "Let's Party", condition: ['시니어급 12월'] });
    expect(ev[2]!.choices).toHaveLength(1);
  });
  it('같은 이름 이벤트는 id 뒤에 순번', () => {
    const ev = normalizeEvents([raw[1]!, raw[1]!], 'c', '100101');
    expect(ev[1]!.id).toBe(`${ev[0]!.id}-2`);
  });
  it('공통 이벤트와 내용이 같으면 분리, 다르면 남김', () => {
    const common = normalizeEvents([raw[1]!], 'g', '0');
    const mine = normalizeEvents([raw[1]!, raw[0]!], 'c', '100101');
    const split = splitCommon(mine, new Map(common.map((e) => [eventKey(e), e])));
    expect(split.commonIds).toEqual([common[0]!.id]);
    expect(split.own.map((e) => e.nameKo)).toEqual(['라이스짱이랑 힘낼게!']);
    const changed = normalizeEvents([{ ...raw[1]!, content: [choice('x', '체력+99')] }], 'c', '1');
    expect(splitCommon(changed, new Map(common.map((e) => [eventKey(e), e]))).variants).toEqual([
      '우라랑☆시험공부',
    ]);
  });
  it('legacy 일본어 이벤트와 보상 토큰으로 jpRef 연결', () => {
    const ev = normalizeEvents(raw.slice(0, 2), 's', '30019');
    const legacy = legacyEventSummaries({
      events: [
        {
          id: '801052001',
          choices: [
            {
              results: [
                {
                  effects: [
                    { type: 105, val: 5 },
                    { type: 201, val: 10 },
                  ],
                },
              ],
            },
            { results: [{ effects: [{ type: 105, val: 5 }] }] },
          ],
        },
        { id: '830019001', choices: [{ results: [{ effects: [{ type: 201, val: 10 }] }] }] },
      ],
    });
    expect(linkJpRefs(ev, legacy).map((e) => e.jpRef)).toEqual(['830019001', '801052001']);
  });
});

describe('목록·ID 대조', () => {
  it('목록 HTML: 육성마·서포트 구역을 나눠 읽는다', () => {
    const html = `<dl class="item-list-type1 umamusume-list"><ul><li data-code="109102" data-icon="a.png"><span><span>[Éclat d&#039;été] 비블로스</span></span></li></ul></dl>
      <dl class="support-card-list"><ul><li data-code="30257" data-type="6" data-icon="b.png" title="[본능은 울부짖고 있는가!?] 터커 브라인"><span></span></li></ul></dl>`;
    expect(parseInvenList(html)).toEqual({
      umamusume: [
        { code: '109102', name: "[Éclat d'été] 비블로스", icon: 'a.png', supportType: null },
      ],
      supportCard: [
        {
          code: '30257',
          name: '[본능은 울부짖고 있는가!?] 터커 브라인',
          icon: 'b.png',
          supportType: 6,
        },
      ],
    });
  });
  it('카드 이름 대조(공백·문장부호 무시)', () => {
    const e = { id: '100101', name: '스페셜 위크', title: '[스페셜 드리머]' };
    expect(checkOwner('[스페셜 드리머] 스페셜 위크', e)).toBe('match');
    expect(checkOwner('[스페셜드리머]스페셜위크', e)).toBe('match');
    expect(checkOwner('[다른 칭호] 스페셜 위크', e)).toBe('nameMismatch');
    expect(checkOwner('[x] y', undefined)).toBe('unknownId');
  });
  it('스킬 대조', () => {
    const names = new Map([['200352', '코너 회복○']]);
    expect(checkSkill({ skillId: '200352', nameKo: '코너 회복○' }, names)).toBe('match');
    expect(checkSkill({ skillId: '200352', nameKo: '코너 회복' }, names)).toBe('nameMismatch');
    expect(checkSkill({ skillId: '1', nameKo: 'x' }, names)).toBe('unknownId');
  });
});

describe('인벤 마크업 예외', () => {
  it('링크 글자에 문장이 통째로 들어간 경우 후보별로 나눈다', () => {
    expect(
      rewards(`${skill('200433', '랜덤으로 『애교○』 또는 게이트 난동 획득')} 힌트 LV+1`),
    ).toEqual([
      { type: 'status', nameKo: '애교○', gain: true, random: true },
      { type: 'skillHint', skillId: '200433', nameKo: '게이트 난동', hintLv: 1, random: true },
    ]);
  });
});

describe('리뷰 지적 회귀', () => {
  it('힌트 레벨 범위 LV+1~3', () => {
    expect(rewards(`${skill('201352', '선행 직선○')} 힌트 LV+1~3`)).toEqual([
      { type: 'skillHint', skillId: '201352', nameKo: '선행 직선○', hintLv: 1, hintLvMax: 3 },
    ]);
  });
  it('분기 머리와 스킬 링크가 한 줄', () => {
    expect(parseRewardLine(`성공 시 : ${skill('200352', '코너 회복○')} 힌트 LV+1`)).toMatchObject({
      branch: '성공 시',
      rewards: [{ type: 'skillHint', skillId: '200352', hintLv: 1 }],
    });
  });
  it('문장부호만 남는 분기 머리 "2위： :"', () => {
    const c = parseChoiceHtml(choice('x', '1위 :', '스피드+10', '2위： :', '스피드+5'), 0).choice!;
    expect(c.outcomes.map((o) => [o.when, o.rewards.length, o.raw.length])).toEqual([
      ['1위', 1, 0],
      ['2위', 1, 0],
    ]);
  });
  it('이름이 같은 연속 공통 이벤트(①②)도 단계별로 분리', () => {
    const raw = [
      { name: '① X', content: [choice('(선택지 없음)', '체력+10')] },
      { name: '② X', content: [choice('(선택지 없음)', '체력+20')] },
    ];
    const common = normalizeEvents(raw, 'g', '0');
    const split = splitCommon(
      normalizeEvents(raw, 'c', '1'),
      new Map(common.map((e) => [eventKey(e), e])),
    );
    expect(split.commonIds).toEqual(common.map((e) => e.id));
    expect(split.own).toEqual([]);
  });
});

describe('일본어 원본으로 맞추기', () => {
  const ev = (name: string, n: number, step: number | null = null): TrainingEvent => ({
    id: `s1-${'0'.repeat(8)}`,
    nameKo: name,
    step,
    condition: null,
    jpRef: null,
    choices: Array.from({ length: n }, (_, i) => ({
      index: i,
      label: `${i}`,
      kind: 'choice' as const,
      outcomes: [{ when: null, rewards: [], raw: [] }],
    })),
  });
  const leg = (id: string, n: number) => ({ id, choices: n, tokens: new Set<string>() });

  it('연속 이벤트 단계 ① ↔ 일본 id 8{서포트}001', () => {
    const r = linkJpRefsDetailed(
      [ev('a', 1, 1), ev('b', 1, 2)],
      [leg('830019002', 1), leg('830019001', 1)],
      '30019',
    );
    expect(r.events.map((e) => e.jpRef)).toEqual(['830019001', '830019002']);
    expect([...r.methods.values()]).toEqual(['step', 'step']);
  });
  it('소거: 선택지 수가 같은 남은 것이 1:1일 때만', () => {
    expect(linkJpRefs([ev('a', 2)], [leg('801', 2), leg('802', 1)]).map((e) => e.jpRef)).toEqual([
      '801',
    ]);
    expect(linkJpRefs([ev('a', 2), ev('b', 2)], [leg('801', 2)]).map((e) => e.jpRef)).toEqual([
      null,
      null,
    ]);
  });
  it('인벤에 빠진 힌트를 연결된 일본어 이벤트에서 채움(fix: jp), 패턴마다 다르면 건너뜀', () => {
    const e = { ...ev('a', 2), jpRef: '801' };
    const legacy = {
      events: [
        {
          id: '801',
          choices: [
            { results: [{ effects: [{ type: 311, val: 1, skillId: 202992 }] }] },
            {
              results: [
                { effects: [{ type: 311, val: 1, skillId: 1 }] },
                { effects: [{ type: 311, val: 2, skillId: 1 }] },
              ],
            },
          ],
        },
      ],
    };
    const r = fillJpHints([e], legacy, (id) => (id === '202992' ? '직선 코스○' : undefined));
    expect(r.filled).toBe(1);
    expect(r.events[0]!.choices[0]!.outcomes[0]!.rewards).toEqual([
      { type: 'skillHint', skillId: '202992', nameKo: '직선 코스○', hintLv: 1, fix: 'jp' },
    ]);
    expect(r.events[0]!.choices[1]!.outcomes[0]!.rewards).toEqual([]);
  });
  it('링크 없는 힌트 이름 → 카탈로그 id(fix: name)', () => {
    const e = ev('a', 1);
    e.choices[0]!.outcomes[0]!.rewards.push({
      type: 'skillHint',
      skillId: null,
      nameKo: '쥐어짜기',
      hintLv: 1,
    });
    const r = resolveSkillNames([e], new Map([['쥐어짜기', '201621']]));
    expect(r.events[0]!.choices[0]!.outcomes[0]!.rewards[0]).toMatchObject({
      skillId: '201621',
      fix: 'name',
    });
  });
  it('힌트 LV+1or3, 괄호 없는 힌트 이름', () => {
    expect(rewards(`${skill('201621', '쥐어짜기')} 힌트 LV+1or3`)).toEqual([
      { type: 'skillHint', skillId: '201621', nameKo: '쥐어짜기', hintLv: 1, hintLvMax: 3 },
    ]);
    expect(rewards('쥐어짜기 힌트 LV+2')).toEqual([
      { type: 'skillHint', skillId: null, nameKo: '쥐어짜기', hintLv: 2 },
    ]);
  });
  it('build: 스킬 이름을 카탈로그 이름으로 통일', () => {
    const e = ev('a', 1);
    e.choices[0]!.outcomes[0]!.rewards.push({
      type: 'skillHint',
      skillId: '201672',
      nameKo: '레커멘드',
      hintLv: 1,
    });
    const [out] = withCatalogSkillNames([e], new Map([['201672', '리커멘드']]));
    expect(out!.choices[0]!.outcomes[0]!.rewards[0]).toMatchObject({ nameKo: '리커멘드' });
  });
});

describe('보정 표(overrides.json)', () => {
  const ev: TrainingEvent = {
    id: 'c108601-00000000',
    nameKo: '구도인가, 왕도인가',
    step: null,
    condition: null,
    jpRef: null,
    choices: [
      {
        index: 0,
        label: '마일에서 기술을 연마하자',
        kind: 'choice',
        outcomes: [
          {
            when: '달성 보상',
            rewards: [{ type: 'skillHint', skillId: '202072', nameKo: '오기', hintLv: 2 }],
            raw: [],
          },
        ],
      },
    ],
  };
  const o: SkillIdOverride = {
    kind: 'chara',
    ownerIds: ['108601', '108602'],
    event: '구도인가, 왕도인가',
    choice: 0,
    fromSkillId: '202072',
    toSkillId: '201072',
    reason: 'test',
    checkedAt: '2026-12-10',
  };
  it('지정한 소유자·이벤트·선택지의 스킬 id만 고치고 fix: manual', () => {
    const used = new Set<number>();
    const [out] = applySkillIdOverrides([ev], 'chara', '108601', [o], used);
    expect(out!.choices[0]!.outcomes[0]!.rewards[0]).toEqual({
      type: 'skillHint',
      skillId: '201072',
      nameKo: '오기',
      hintLv: 2,
      fix: 'manual',
    });
    expect(used).toEqual(new Set([0]));
    expect(applySkillIdOverrides([ev], 'chara', '100101', [o], new Set())).toEqual([ev]);
  });
  it('커밋된 보정 표가 스키마에 맞다', () => {
    expect(
      EventOverridesFile.safeParse(readJson(path.join(KR_EVENTS_DIR, 'overrides.json'))).success,
    ).toBe(true);
  });
});

describe('콜론 없는 조건 줄(결과 분기)', () => {
  const outcomes = (...lines: string[]) =>
    parseChoiceHtml(
      `<div class="word">A</div><div class="reward">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`,
      0,
    ).choice!.outcomes.map((o) => [o.when, o.rewards.length, o.raw]);

  it('조건 아래 줄을 그 조건의 결과로 나눈다(앞의 것은 늘 받는 것)', () => {
    expect(
      outcomes(
        '지능+3',
        '하이세이코의 지침 게이지+1',
        '<br>하이세이코의 인도 미소지 시 :',
        '하이세이코의 우정도+1',
        '<br>정열 존 상태일 때',
        '스킬 Pt+5~6',
        '<br>외출 이벤트 해금 + 정열 존 상태가 아닐 때',
        '『정열 존: 전설을 구현한 자』 획득',
      ),
    ).toEqual([
      [null, 1, ['하이세이코의 지침 게이지+1']],
      ['하이세이코의 인도 미소지 시', 1, []],
      ['정열 존 상태일 때', 1, []],
      ['외출 이벤트 해금 + 정열 존 상태가 아닐 때', 1, []],
    ]);
    expect(outcomes('컨디션+1', '<br>시나리오 링크 시', '모든 경기 Lv+1')).toEqual([
      [null, 1, []],
      ['시나리오 링크 시', 0, ['모든 경기 Lv+1']],
    ]);
  });

  it('조건으로 시작하면 늘 받는 결과가 없다', () => {
    for (const [a, b] of [
      ['컨디션 최상', '컨디션 저조 또는 최악'],
      ['컨디션 저조 이상', '컨디션 최악'],
      ['「Desire」 이벤트에서 1번째 선택지 선택', '「Desire」 이벤트에서 다른 선택지 선택'],
      ['스마트 팔콘 편성 시', '스마트 팔콘 미편성 시'],
    ] as const)
      expect(outcomes(a, '체력+20', `<br>${b}`, '체력+5')).toEqual([
        [a, 1, []],
        [b, 1, []],
      ]);
    expect(
      outcomes('근성+15', '<br>「② 가면」이벤트에서 1번째 선택지 선택 후 성공 시', '스킬 Pt+30'),
    ).toEqual([
      [null, 1, []],
      ['「② 가면」이벤트에서 1번째 선택지 선택 후 성공 시', 1, []],
    ]);
  });

  it('조건이 아닌 문구는 원문으로 남는다', () => {
    expect(
      outcomes(
        '다음 턴 편성 서포트 카드의 특기율 상승+20',
        '벚꽃상, 야스다 기념 승리 시 히든 이벤트 발생',
        '『정열 존: 전설을 구현한 자』 획득',
      ),
    ).toEqual([
      [
        null,
        1,
        [
          '다음 턴 편성 서포트 카드의 특기율 상승+20',
          '벚꽃상, 야스다 기념 승리 시 히든 이벤트 발생',
        ],
      ],
    ]);
  });
});

describe('두 값 가운데 하나("A/B")와 기호가 잘못 적힌 줄', () => {
  it.each([
    ['체력-5/-15', { type: 'energy', value: -15, max: -5 }],
    ['스킬 Pt++15/+45', { type: 'skillPt', value: 15, max: 45 }],
    ['지능++5/+10', { type: 'stat', stat: 'wit', value: 5, max: 10 }],
    ['오토나시 기자의 우정도)+10', { type: 'bond', target: '오토나시 기자', value: 10 }],
    [
      '<a data-uma-skill-code="200941" href="https://uma.inven.co.kr/db/skill/200941">추입 주저</a> 힌트 LV++1/+3',
      { type: 'skillHint', skillId: '200941', nameKo: '추입 주저', hintLv: 1, hintLvMax: 3 },
    ],
  ])('%s', (line, reward) => {
    expect(parseRewardLine(line).rewards).toEqual([reward]);
  });
});
