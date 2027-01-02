// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { validateFeatures } from '@uma/runtime';
import {
  buildEventIndex,
  buildMyEventIndex,
  buildSkillDictionary,
  replay,
  summarizeChoice,
  type TrainingEntry,
  type TrainingEntryBody,
} from '@uma/domain/training';
import type { EventReward, TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import type { MergedGimmick } from '@uma/domain/guides';
import feature from './index.ts';
import { deckSlotViews } from './deck-view.ts';
import { isOverlaySnapshot, overlayDeck, overlaySnapshot } from './overlay-model.ts';
import {
  recordDate,
  solidDate,
  gimmickCards,
  gimmickScreenOf,
  describeChoice,
  eventName,
  matchDiag,
  sameDeck,
  statTotal,
  summarize,
  turnLabel,
} from './model.ts';
import { GimmickCards } from './Gimmicks.tsx';
import { OverlayView } from './Overlay.tsx';
import { m } from './messages.ts';

const event: TrainingEvent = {
  id: 's30001-00000001',
  nameKo: '모퉁이에선 조심할게요!',
  step: null,
  condition: null,
  jpRef: null,
  choices: [
    {
      index: 0,
      label: '지금 힘을 다 안 쓰는 게 좋아',
      kind: 'choice',
      outcomes: [
        {
          when: null,
          rewards: [
            { type: 'stat', stat: 'speed', value: 10 },
            { type: 'skillHint', skillId: '200762', nameKo: '외장 탱크', hintLv: 1 },
          ],
          raw: [],
        },
      ],
    },
    {
      index: 1,
      label: '서둘러 가봐',
      kind: 'choice',
      outcomes: [
        {
          when: null,
          rewards: [
            { type: 'energy', value: -20, max: -5 },
            { type: 'skillPt', value: 20 },
          ],
          raw: [],
        },
      ],
    },
  ],
};
const file = {
  schemaVersion: 1,
  meta: {},
  attribution: { text: '이벤트 데이터: 인벤 우마무스메 DB', url: 'u', checkedAt: '2026-12-10' },
  owner: { kind: 'support', id: '30001' },
  idCheck: { status: 'match', invenName: 'x' },
  commonEventIds: [],
  items: [event, { ...event, id: 's30001-00000002', nameKo: '다른 이벤트', choices: [] }],
} as unknown as TrainingEventsFile;
const index = buildEventIndex({ supports: [{ id: '30001', file }, null, null, null, null, null] });
const skills = buildSkillDictionary([{ id: '200762', name: '외장 탱크', cost: 180 }]);
const profile = {
  index: { '200762': 0 },
  skills: [{ grade: 'core' }],
} as unknown as GoalProfile;

let seq = 0;
const E = (key: string, body: TrainingEntryBody) =>
  ({ ...body, key, seq: ++seq, at: seq }) as TrainingEntry;
const log = [
  // 처음부터 본 육성
  E('start', { kind: 'deck-seen', deck: {} }),
  E('deck', { kind: 'deck', deck: { trainee: '100101', supports: ['30001'] } }),
  E('hud:1', {
    kind: 'hud',
    dateText: '클래식급 4월 후반',
    stats: [300, 200, 250, 150, 220],
    skillPt: 340,
    moodText: '호조',
    energy: 70,
    turnsLeft: 40,
  }),
  E('event:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a', 'b'] }),
  E('hint:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
];
const state = replay(log, { events: index, skills });

describe('육성 도우미 FeatureModule', () => {
  it('등록표 검사 통과, 육성 메뉴, 받는 intent는 training.askAi·connect·getBudgetSnapshot·overlayAction·saveUnknownEvent·setPaused', () => {
    expect(validateFeatures([feature])).toEqual([]);
    expect(feature.nav).toEqual({ group: 'train' });
    // TRN-10: 오버레이·버블 [이 이벤트 저장]
    expect(Object.keys(feature.intents ?? {}).sort()).toEqual([
      'training.askAi',
      'training.connect',
      'training.getBudgetSnapshot',
      'training.overlayAction',
      'training.saveUnknownEvent',
      'training.setPaused',
    ]);
    expect(feature.storage?.map((s) => s.name)).toEqual([
      'training.sessions',
      'training.settings',
      'training.myEvents',
      'training.ai',
      'training.aiDevice',
      'training.faces',
      'training.runFaces',
    ]);
  });
});

describe('표시 계산', () => {
  it('선택지 문장', () => {
    expect(describeChoice(summarizeChoice(event.choices[0]!))).toEqual([
      '스피드 +10',
      '힌트 외장 탱크 Lv1',
    ]);
    expect(describeChoice(summarizeChoice(event.choices[1]!))).toEqual([
      '체력 -20~-5',
      '스킬 Pt +20',
    ]);
  });

  it('갈래의 종류가 다르거나 이름이 있으면 나눠 적고, 값만 다르면 범위로 적는다(D339)', () => {
    const say = (...outcomes: [string | null, ...EventReward[]][]) =>
      describeChoice(
        summarizeChoice({
          index: 0,
          label: null,
          kind: 'choice',
          outcomes: outcomes.map(([when, ...rewards]) => ({ when, rewards, raw: [] })),
        }),
      );
    const hp = (value: number): EventReward => ({ type: 'energy', value });
    const pt = (value: number): EventReward => ({ type: 'skillPt', value });
    const stat = (name: 'speed' | 'power', value: number): EventReward => ({
      type: 'stat',
      stat: name,
      value,
    });
    // '마음을 담은 컵케이크'
    expect(
      say([null, hp(30), pt(10)], ['또는', hp(30), pt(10), stat('speed', -5), stat('power', 5)]),
    ).toEqual(['체력 +30', '스킬 Pt +10', '갈래 1: 더 없음', '갈래 2: 스피드 -5 · 파워 +5']);
    // '우당탕탕 대운동회!'
    expect(say([null, pt(30)], ['또는', hp(-5)])).toEqual([
      '갈래 1: 스킬 Pt +30',
      '갈래 2: 체력 -5',
    ]);
    // '레이스 우승!'
    expect(say(['G1', pt(45)], ['op', pt(30)], ['공통', hp(-15)])).toEqual([
      '체력 -15',
      'G1: 스킬 Pt +45',
      'op: 스킬 Pt +30',
    ]);
    expect(say([null, hp(-5)], ['또는', hp(-20)])).toEqual(['체력 -20~-5']);
  });

  it("조건이 맞아야 더해 받는 것은 섞지 않고 조건을 붙인다('전설급 회식!?', T01 자료)", () => {
    const gain = (when: string | null, ...rewards: EventReward[]) => ({ when, rewards, raw: [] });
    const outcomes = [
      gain(null, { type: 'energy', value: 3 }, { type: 'skillPt', value: 3 }),
      gain('정열 존 상태일 때', { type: 'skillPt', value: 5, max: 6 }),
      gain('외출 이벤트 해금 + 정열 존 상태가 아닐 때', {
        type: 'status',
        nameKo: '정열 존',
        gain: true,
      } as EventReward),
      gain('「② 다양한 얼굴의 마스크」이벤트에서 1번째 선택지 선택 후 성공 시', {
        type: 'skillHint',
        skillId: '200762',
        nameKo: '외장 탱크',
        hintLv: 2,
      }),
      // 자료에 원문만 있는 것은 적을 것이 없다
      gain('시나리오 링크 시'),
    ];
    const sum = summarizeChoice({ index: 0, label: null, kind: 'choice', outcomes });
    expect(sum.branched).toBe(false);
    expect(describeChoice(sum)).toEqual([
      '체력 +3',
      '스킬 Pt +3',
      '스킬 Pt +5~+6 (정열 존일 때)',
      '정열 존 (외출 이벤트 해금 + 정열 존이 아닐 때)',
      '힌트 외장 탱크 Lv2 (②에서 1번째 선택지 성공 시)',
    ]);
  });

  it('이벤트 이름에 단계를 붙이되, 이름에 번호가 있으면 두 번 적지 않는다(D52)', () => {
    expect(eventName({ nameKo: '함께 달리는 아침', step: 2 })).toBe('함께 달리는 아침 (2)');
    expect(eventName({ nameKo: '취재① : 취재, 그리고', step: 1 })).toBe('취재① : 취재, 그리고');
    expect(eventName({ nameKo: '단계 없음', step: null })).toBe('단계 없음');
  });

  it('턴 이름', () => {
    expect(turnLabel(32)).toBe('클래식 4월 후반');
    expect(turnLabel(1)).toBe('주니어 1월 전반');
    expect(turnLabel(74)).toBe('파이널즈 2');
    expect(turnLabel(null)).toBeNull();
  });

  it('오버레이 내용: 이벤트 화면일 때만 선택지, 목표 스킬 강조, 남은 이벤트', () => {
    const base = {
      state,
      live: 'on' as const,
      events: index,
      skills,
      profile,
      names: { support: () => '서포트 A', card: () => '육성마' },
      attribution: file.attribution.text,
    };
    const off = overlaySnapshot({ ...base, eventOnScreen: false });
    expect(off.event).toBeNull();
    expect(off.turn).toMatchObject({ label: '클래식 4월 후반', skillPt: 340, mood: '양호' });
    expect(off.hints).toEqual([{ name: '외장 탱크', lv: 1, important: true, uncertain: false }]);
    // 배운 스킬은 힌트에서 뺀다(D180)
    const learned = { ...state, acquired: { '200762': { acquired: true, manual: false } } };
    expect(overlaySnapshot({ ...base, state: learned, eventOnScreen: false }).hints).toEqual([]);
    expect(off.remaining).toEqual([{ label: '서포트 A', remaining: 1, total: 2, important: 0 }]);
    const on = overlaySnapshot({ ...base, eventOnScreen: true });
    expect(on.event!.choices[0]).toMatchObject({
      important: true,
      effects: ['스피드 +10', '힌트 외장 탱크 Lv1'],
    });
    // 못 받은 힌트(TRN-14)는 있을 때만 싣는다
    expect(on).not.toHaveProperty('missing');
    const missing = [
      {
        name: '좋은 출발',
        cards: ['서포트 A'],
        ways: ['training' as const],
        gone: false,
        planned: false,
        important: false,
      },
    ];
    const more = overlaySnapshot({ ...base, eventOnScreen: false, missing });
    expect(more).toEqual({ ...off, missing });
    expect(JSON.parse(JSON.stringify(more))).toEqual(more);
    // 직렬화해도 같다(BroadcastChannel로 보냄)
    expect(JSON.parse(JSON.stringify(on))).toEqual(on);
    expect(isOverlaySnapshot(on)).toBe(true);
    expect(isOverlaySnapshot({ v: 2 })).toBe(false);
  });

  it('기록 요약과 같은 덱 비교', () => {
    const sum = summarize(state);
    expect(sum).toMatchObject({ trainee: '100101', lastTurn: 32, hints: 1, ended: false });
    expect(statTotal(sum.stats)).toBe(1120);
    expect(sameDeck(sum, { ...sum, supports: [...sum.supports].reverse() })).toBe(true);
    expect(sameDeck(sum, { ...sum, trainee: '100102' })).toBe(false);
  });
});

describe('오버레이 화면', () => {
  it('턴·선택지·힌트·남은 이벤트를 그린다', () => {
    const snap = overlaySnapshot({
      state,
      live: 'on',
      eventOnScreen: true,
      events: index,
      skills,
      profile,
      names: null,
      attribution: '이벤트 데이터: 인벤 우마무스메 DB',
    });
    render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.getByText(/^클래식 4월 후반/)).toBeTruthy();
    expect(screen.getByText('지금 힘을 다 안 쓰는 게 좋아')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `${m.now.hints} 1개` }));
    expect(screen.getByText('외장 탱크 Lv1')).toBeTruthy();
    expect(screen.getByText('이벤트 데이터: 인벤 우마무스메 DB')).toBeTruthy();
  });
  it('패널이 읽을 자리를 가리면 짧게 알린다(D85)', () => {
    const make = (cover: 'event' | null) =>
      overlaySnapshot({
        state,
        live: 'on',
        eventOnScreen: false,
        events: index,
        skills,
        profile,
        names: null,
        attribution: null,
        cover,
      });
    const { rerender } = render(<OverlayView snap={make('event')} clickThrough={false} />);
    expect(screen.getByRole('status').textContent).toContain('패널이 이벤트 제목을 가려요');
    rerender(<OverlayView snap={make(null)} clickThrough={false} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('내용이 없으면 빈 상태', () => {
    render(<OverlayView snap={null} clickThrough={false} />);
    expect(screen.getByText('진행 중인 육성이 없어요')).toBeTruthy();
  });

  it('클릭 통과: 꺼져 있으면 띠가 없고 단추는 [켜기], 켜지면 띠와 끄는 방법, 단추는 [끄기]', () => {
    const toggle = vi.fn();
    const { rerender } = render(
      <OverlayView
        snap={null}
        clickThrough={false}
        offHint="버블을 길게 눌러 끄기"
        onClickThrough={toggle}
      />,
    );
    expect(screen.queryByRole('status')).toBeNull();
    const on = screen.getByRole('button', { name: '클릭 통과 켜기' });
    expect(on.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(on);
    expect(toggle).toHaveBeenCalledWith(true);
    rerender(
      <OverlayView
        snap={null}
        clickThrough={true}
        offHint="버블을 길게 눌러 끄기"
        onClickThrough={toggle}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('클릭 통과 중');
    expect(screen.getByText('버블을 길게 눌러 끄기')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '클릭 통과 끄기' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });
});

describe('개발용 진단 줄', () => {
  it('스냅숏에 diag가 있으면 오버레이 아래에 보이고, 없으면 생략한다', () => {
    const base = overlaySnapshot({
      state: null,
      live: 'on',
      eventOnScreen: false,
      events: null,
      skills: null,
      profile: null,
      names: null,
      attribution: null,
    });
    expect('diag' in base).toBe(false);
    const withDiag = overlaySnapshot({
      state: null,
      live: 'on',
      eventOnScreen: false,
      events: null,
      skills: null,
      profile: null,
      names: null,
      attribution: null,
      diag: '원본 720×1680 → 게임 0,40 720×1640(0.4390) · other · portrait-tall',
    });
    expect(isOverlaySnapshot(withDiag)).toBe(true);
    render(<OverlayView snap={withDiag} clickThrough={false} />);
    expect(screen.getByText(/other · portrait-tall/)).toBeTruthy();
  });
});

describe('클릭 통과 문구(플랫폼별)', () => {
  it('안드로이드는 버블 길게 누르기, 데스크톱·웹은 육성 화면에서 끈다', () => {
    expect(m.clickThroughOffHint('android')).toBe('버블을 길게 눌러 끄기');
    expect(m.clickThroughOffHint('desktop')).toBe('육성 화면에서 끄기');
    expect(m.clickThroughHelp('android')).toContain('버블 길게 누르기');
    expect(m.clickThroughHelp('desktop')).toContain('이 화면에서');
    expect(m.clickThroughHelp('web')).toBe(m.clickThroughHelp('desktop'));
  });
});

describe('진단 한 줄(숫자·id만)', () => {
  const ctx = { events: index, skills };
  it('대조 결과를 id·점수로, 원문은 남기지 않는다', () => {
    const ev = matchDiag({ kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a'] }, ctx)!;
    expect(ev).toBe('UmaCapture match event id=s30001-00000001 conf=1.00 cands=1');
    const hint = matchDiag({ kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }, ctx)!;
    expect(hint).toBe('UmaCapture match hint ids=200762 lv=+1 conf=1.00');
    expect(hint).not.toContain('외장');
    expect(matchDiag({ kind: 'skill-seen', name: '외장 탱크', hintLv: 2, cost: 144 }, ctx)).toBe(
      'UmaCapture match skill ids=200762 lv=2 sp=144 conf=1.00',
    );
    expect(
      matchDiag(
        {
          kind: 'hud',
          dateText: '클래식급 4월 후반',
          stats: [],
          skillPt: null,
          moodText: null,
          energy: null,
          turnsLeft: null,
        },
        ctx,
      ),
    ).toBe('UmaCapture match hud turn=32');
    expect(matchDiag({ kind: 'event', title: '전혀 없는 제목입니다', choices: [] }, ctx)).toBe(
      'UmaCapture match event id=n conf=n cands=0',
    );
    expect(matchDiag({ kind: 'end' }, ctx)).toBeNull();
  });
});

describe('덱 카드·인자별 스킬(TRN-09)', () => {
  const sk = buildSkillDictionary([
    { id: '200762', name: '외장 탱크', cost: 180 },
    { id: '200012', name: '좋은 출발', cost: 120 },
  ]);
  const st = replay(
    [
      ...log,
      E('m:a', { kind: 'set-acquired', skillId: '200012', acquired: true }),
      E('m:p', { kind: 'link-parent', slot: 0, individualId: 'ind-1' }),
      E('deck2', { kind: 'deck', deck: { parents: ['100201', '100301'] } }),
    ],
    { events: index, skills: sk },
  );
  const slots = deckSlotViews({
    state: st,
    card: () => ({ skills: { unique: [], innate: ['200012'], awakening: [], event: [] } }),
    support: () => ({ hintSkills: ['200012', '200762'], eventSkills: [] }),
    individual: (id) =>
      id === 'ind-1'
        ? { factors: [{ name: '외장 탱크', stars: 3, category: 'skill' }] }
        : undefined,
    skills: sk,
    profile,
  });

  it('칸 9개, 목표 스킬 먼저, 힌트 Lv·획득', () => {
    expect(slots.map((x) => x.ref.kind)).toEqual([
      'trainee',
      ...Array(6).fill('support'),
      'parent',
      'parent',
    ]);
    const sup = slots[1]!.rows!;
    expect(sup.map((r) => [r.name, r.hintLv, r.acquired, r.important])).toEqual([
      ['외장 탱크', 1, false, true],
      ['좋은 출발', 0, true, false],
    ]);
  });

  it('부모: 연결한 칸만 흰 인자, 연결 없으면 null(인자 정보 없음)', () => {
    expect(slots[7]!.rows!.map((r) => [r.name, r.stars])).toEqual([['외장 탱크', 3]]);
    expect(slots[8]!.rows).toBeNull();
    expect(slots[7]!.linked).toBe('ind-1');
  });

  it('부모: 연결한 개체가 지워졌으면 연결 없음(다시 고를 수 있게)', () => {
    const gone = deckSlotViews({
      state: st,
      card: () => undefined,
      support: () => undefined,
      individual: () => undefined,
      skills: sk,
      profile,
    });
    expect(gone[7]).toMatchObject({ rows: null, linked: null });
  });

  it('오버레이: 카드를 모르는 부모 칸도 개체를 연결했으면 나온다(D412)', () => {
    const at = (parents: (string | null)[], name?: string) =>
      overlayDeck(
        deckSlotViews({
          state: replay(
            [
              E('m:p', { kind: 'link-parent', slot: 0, individualId: 'ind-1' }),
              E('d', { kind: 'deck', deck: { parents } as never }),
            ],
            { events: index, skills: sk },
          ),
          card: () => undefined,
          support: () => undefined,
          individual: () => ({
            name,
            factors: [{ name: '외장 탱크', stars: 3, category: 'skill' }],
          }),
          skills: sk,
          profile,
        }),
        { card: (id) => `카드${id}`, support: () => undefined },
      ).map((x) => [x.kind, x.label, x.skills?.map((k) => k.name)]);
    expect(at([null, null], '내 개체')).toEqual([['parent', '내 개체', ['외장 탱크']]]);
    expect(at([null, null])).toEqual([['parent', '부모 1번', ['외장 탱크']]]);
    expect(at(['100201', null], '내 개체')).toEqual([['parent', '카드100201', ['외장 탱크']]]);
  });

  it('오버레이: 빈 칸은 빼고 이름·스킬만', () => {
    const d = overlayDeck(slots, { card: (id) => `카드${id}`, support: (id) => `서포트${id}` });
    expect(d.map((x) => [x.kind, x.label])).toEqual([
      ['trainee', '카드100101'],
      ['support', '서포트30001'],
      ['parent', '카드100201'],
      ['parent', '카드100301'],
    ]);
    expect(d[3]!.skills).toBeNull();
    render(
      <OverlayView
        snap={{
          ...overlaySnapshot({
            state: st,
            live: 'on',
            eventOnScreen: false,
            events: index,
            skills: sk,
            profile,
            names: null,
            attribution: null,
          }),
          deck: d,
        }}
        clickThrough={false}
      />,
    );
    // 덱은 접힌 채 시작한다
    fireEvent.click(screen.getByRole('button', { name: `${m.deckSkills.row} 4개` }));
    fireEvent.click(screen.getByRole('button', { name: '서포트30001' }));
    expect(screen.getByText('좋은 출발')).toBeTruthy();
    expect(screen.getByText(m.deckSkills.acquired)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '카드100301' }));
    expect(screen.getByText(m.deckSkills.noFactors)).toBeTruthy();
  });
});

describe('기믹 시점 공략(TRN-08)', () => {
  const g = (over: Partial<MergedGimmick>): MergedGimmick => ({
    key: 'mujinto/a',
    id: 'a',
    scenarioId: 'mujinto',
    name: '건설 계획',
    timing: { kind: 'turns', from: 25, to: 26 },
    choices: ['식당', '도서관'],
    hiddenChoices: [],
    reason: '초반 스탯',
    memo: null,
    source: 'https://example.com/a',
    checkedAt: '2026-12-12',
    origin: 'default',
    defaultChanged: false,
    ...over,
  });
  const items = [
    g({}),
    g({ key: 'mujinto/b', id: 'b', name: '모두 숨김', choices: [], hiddenChoices: ['x'] }),
    g({
      key: 'mujinto/c',
      id: 'c',
      name: '화면 기믹',
      timing: { kind: 'screen', screen: 'build' },
    }),
    g({ key: 'ura/d', id: 'd', scenarioId: 'ura', name: '다른 시나리오' }),
  ];

  it('시나리오·턴이 맞는 턴 기믹만, 사용자가 선택을 모두 숨긴 것은 뺀다', () => {
    expect(gimmickCards(items, { scenarioId: 'mujinto', turn: 25 }).map((c) => c.name)).toEqual([
      '건설 계획',
    ]);
    expect(gimmickCards(items, { scenarioId: 'mujinto', turn: 25 })[0]!.timing).toBe(
      '클래식 1월 전반 ~ 1월 후반',
    );
  });

  it('화면 기믹은 그 화면이 떠 있을 때만(턴과 함께여도), 화면 종류 대응은 fixture 뒤에 채운다', () => {
    expect(
      gimmickCards(items, { scenarioId: 'mujinto', turn: null, screen: 'build' }).map(
        (c) => c.name,
      ),
    ).toEqual(['화면 기믹']);
    expect(
      gimmickCards(items, { scenarioId: 'mujinto', turn: 25, screen: 'build' }).map((c) => c.name),
    ).toEqual(['건설 계획', '화면 기믹']);
    expect(gimmickCards(items, { scenarioId: 'mujinto', turn: 30, screen: 'other' })).toEqual([]);
    expect(gimmickScreenOf('training-hud')).toBeNull();
    expect(gimmickScreenOf(null)).toBeNull();
  });

  it('시점이 지났거나 시나리오·턴을 모르면 없다', () => {
    expect(gimmickCards(items, { scenarioId: 'mujinto', turn: 27 })).toEqual([]);
    expect(gimmickCards(items, { scenarioId: null, turn: 25 })).toEqual([]);
    expect(gimmickCards(items, { scenarioId: 'mujinto', turn: null })).toEqual([]);
    expect(gimmickCards(null, { scenarioId: 'mujinto', turn: 25 })).toEqual([]);
  });

  it('이사장 우정은 카드와 한 줄에 모두 글로 적는다. 팬 수는 채웠다고 하지 않는다(B10a)', () => {
    const text = (over: Partial<MergedGimmick>, director: 'met' | 'short' | null) => {
      const cards = gimmickCards([g({ id: 'unique-lv-apr', ...over })], {
        scenarioId: 'mujinto',
        turn: 25,
        director,
      });
      const { container, unmount } = render(<GimmickCards cards={cards} />);
      const out = container.textContent;
      unmount();
      return out;
    };
    for (const over of [{}, { deadline: true }]) {
      expect(text(over, 'met')).toContain('이사장 우정은 채웠어요');
      expect(text(over, 'short')).toContain('마지막으로 본 이사장 우정은 모자랐어요');
      expect(text(over, null)).not.toContain('이사장');
      for (const d of ['met', 'short'] as const)
        expect(text(over, d)).not.toMatch(/팬.*(채웠|모자)/);
    }
  });

  it('마감이 있는 조건은 이름과 마감만 한 줄로 보이고, 추천 선택과 원문은 뺀다', () => {
    const fans = g({ name: '팬 6만', timing: { kind: 'turns', from: 41, to: 51 }, deadline: true });
    const cards = gimmickCards([fans], { scenarioId: 'mujinto', turn: 41 });
    const { container } = render(<GimmickCards cards={cards} />);
    const line = container.querySelector('p')!.textContent;
    expect(line).toContain('팬 6만');
    expect(line).toContain('시니어 2월 전반까지');
    expect(container.querySelector('ol, a')).toBeNull();
  });

  it('지금 덱의 편성이면 어느 덱인지 카드 머리에 적는다(B11)', () => {
    const [card] = gimmickCards(items, { scenarioId: 'mujinto', turn: 25 });
    const cards = [{ ...card!, deck: '스피드 2·파워 2 덱' }];
    const { container, unmount } = render(<GimmickCards cards={cards} />);
    expect(container.querySelector('.training-gimmick__head')!.textContent).toContain(
      '스피드 2·파워 2 덱',
    );
    unmount();
  });

  it('오버레이에 카드: 첫 추천이 앞, 이유는 ⓘ, 원문 링크', () => {
    const cards = gimmickCards(items, { scenarioId: 'mujinto', turn: 26 });
    const snap = overlaySnapshot({
      state: null,
      live: 'on',
      eventOnScreen: false,
      events: null,
      skills: null,
      profile: null,
      names: null,
      attribution: null,
      gimmicks: cards,
    });
    expect(snap.gimmicks).toHaveLength(1);
    render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.getByText('건설 계획')).toBeTruthy();
    const list = screen.getByRole('list', { name: m.gimmick.choices });
    expect([...list.querySelectorAll('li')].map((l) => l.textContent)).toEqual(['식당', '도서관']);
    expect(screen.getByRole('link', { name: /원문/ }).getAttribute('href')).toBe(
      'https://example.com/a',
    );
    expect(
      overlaySnapshot({
        ...{
          state: null,
          live: 'on',
          eventOnScreen: false,
          events: null,
          skills: null,
          profile: null,
          names: null,
          attribution: null,
        },
        gimmicks: [],
      }).gimmicks,
    ).toBeUndefined();
  });
});

describe('오버레이: 내 이벤트 기록(TRN-10)', () => {
  const myEv = {
    id: 'my-1',
    title: '무인도 프로젝트, 시동!',
    choices: [{ label: '간다', result: '스피드 +10' }],
    scenarioId: 'mujinto',
    owner: { kind: 'scenario' as const, id: null },
    trainee: null,
    picked: 0,
    memo: '',
    savedAt: 'T',
    updatedAt: 'T',
  };
  const base = {
    live: 'on' as const,
    eventOnScreen: true,
    events: index,
    skills,
    profile: null,
    names: null,
    attribution: null,
  };

  it('내 기록으로 맞춘 이벤트는 "내 기록" 표시와 저장한 결과', () => {
    const my = buildMyEventIndex([myEv]);
    const st = replay([E('e:9', { kind: 'event', title: '무인도 프로젝트, 시동!', choices: [] })], {
      events: index,
      skills,
      myEvents: my,
    });
    const snap = overlaySnapshot({ ...base, state: st, myEvents: my });
    expect(snap.event).toMatchObject({ title: '무인도 프로젝트, 시동!', mine: true });
    expect(snap.event!.choices[0]).toMatchObject({ label: '간다', effects: ['스피드 +10'] });
    expect(snap.unknownEvent).toBeUndefined();
  });

  it('어디에도 없는 이벤트: 제목만, 저장 단추는 onSaveEvent를 준 곳에서만', () => {
    const read = (choices: string[]) =>
      overlaySnapshot({
        ...base,
        state: replay([E('e:9', { kind: 'event', title: '처음 보는 이벤트', choices })], {
          events: index,
          skills,
        }),
      });
    const snap = read(['다음은 술래 교대!', '핸디캡을 좀 주는 게 어때?']);
    expect(snap.unknownEvent).toEqual({ title: '처음 보는 이벤트' });
    const { unmount } = render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.queryByRole('button', { name: m.myEvents.saveThis })).toBeNull();
    unmount();
    const onSave = vi.fn();
    render(<OverlayView snap={snap} clickThrough={false} onSaveEvent={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: m.myEvents.saveThis }));
    expect(onSave).toHaveBeenCalled();
    // 선택지가 없는 이벤트와 훈련 이름은 알리지 않는다(D114). 잡글을 읽었어도
    for (const none of [read([]), read(['7 、툴튜ㆍ 즈7'])]) {
      expect(none.unknownEvent).toBeUndefined();
      expect(none.event).toBeNull();
    }
  });

  it('카드마다 결과가 다른 이벤트에는 표시를 붙인다(D127)', () => {
    const one = index.all.find((x) => x.event.choices.some((c) => c.kind === 'choice'))!;
    const a = { ...one, owner: { kind: 'shared' as const } };
    const b = { ...a, event: { ...a.event, id: 'other' } };
    const shown = (...all: (typeof a)[]) => {
      const events = { all, owners: [], byId: (id: string) => all.find((x) => x.event.id === id) };
      const state = replay([E('e:9', { kind: 'event', title: one.event.nameKo, choices: [] })], {
        events,
        skills,
      });
      return overlaySnapshot({ ...base, events, state });
    };
    expect(shown(a).event!.varies).toBeUndefined();
    const snap = shown(a, b);
    expect(snap.event!.varies).toBe(true);
    render(<OverlayView snap={snap} clickThrough={false} />);
    expect(screen.getByText(m.events.varies)).toBeTruthy();
  });

  it('고를 것이 없는 이벤트는 자료에 있어도, 내 기록이어도 알리지 않는다(D114)', () => {
    const none = {
      ...index.all[0]!,
      event: {
        ...index.all[0]!.event,
        choices: [{ index: 0, label: null, kind: 'none' as const, outcomes: [] }],
      },
    };
    const events = { all: [none], owners: [], byId: () => none };
    const title = none.event.nameKo;
    const st = replay([E('e:9', { kind: 'event', title, choices: [] })], { events, skills });
    expect(st.current!.eventId).toBe(none.event.id);
    expect(overlaySnapshot({ ...base, events, state: st }).event).toBeNull();

    const my = buildMyEventIndex([{ ...myEv, choices: [] }]);
    const mine = replay([E('e:9', { kind: 'event', title: myEv.title, choices: [] })], {
      events: index,
      skills,
      myEvents: my,
    });
    expect(mine.current!.myEventId).toBe(myEv.id);
    const snap = overlaySnapshot({ ...base, state: mine, myEvents: my });
    expect([snap.event, snap.unknownEvent]).toEqual([null, undefined]);
  });
});

describe('오버레이 UI 점검(#10·#21·#26)', () => {
  const snap = {
    v: 1 as const,
    live: 'paused' as const,
    turn: {
      label: '클래식 7월 전반',
      stats: [1032, 845, 1120, 698, 1205],
      skillPt: 1320,
      mood: null,
      energy: null,
      turnsLeft: null,
    },
    event: null,
    hints: [{ name: '직선 가속', lv: 1, important: false, uncertain: true }],
    remaining: [],
    attribution: null,
  };
  it('스탯·Pt 쉼표, 불확실 힌트는 ? 대신 확인 필요, 일시 정지면 [다시 시작]', () => {
    const onResume = vi.fn();
    render(<OverlayView snap={snap} clickThrough={false} onResume={onResume} />);
    expect(screen.getByText('클래식 7월 전반, 1,320 Pt')).toBeTruthy();
    expect(screen.getByRole('heading', { name: m.panel.paused })).toBeTruthy();
    expect(screen.getByText('1,205')).toBeTruthy();
    // 접은 행에서도 확인할 힌트가 있는지 안다
    fireEvent.click(screen.getByRole('button', { name: `${m.now.hints} ${m.panel.unsure}` }));
    expect(screen.queryByText(/\?$/)).toBeNull();
    expect(screen.getByText(/직선 가속/).textContent).toContain(m.hints.check);
    fireEvent.click(screen.getByRole('button', { name: m.resume }));
    expect(onResume).toHaveBeenCalled();
  });
  it('빈 상태 [앱 열기]는 onOpenApp을 준 곳에서만', () => {
    const { unmount } = render(<OverlayView snap={null} clickThrough={false} />);
    expect(screen.queryByRole('button', { name: m.openApp })).toBeNull();
    unmount();
    const onOpenApp = vi.fn();
    render(<OverlayView snap={null} clickThrough={false} onOpenApp={onOpenApp} />);
    fireEvent.click(screen.getByRole('button', { name: m.openApp }));
    expect(onOpenApp).toHaveBeenCalled();
  });
});

describe('기록 날짜(리뷰 16)', () => {
  it('저장 시각을 KST 날짜로', () => {
    expect(recordDate('2026-12-14T16:30:00.000Z')).toBe('2026-12-15');
    expect(recordDate('2026-12-15T14:59:00.000Z')).toBe('2026-12-15');
    expect(recordDate('2026-12-15T15:00:00.000Z')).toBe('2026-12-16');
    // 문장 속에서는 줄이 바뀌어도 날짜가 갈라지지 않는다(D478)
    expect(solidDate('2026-12-15')).toBe('2026-\u206012-\u206015');
  });
});
