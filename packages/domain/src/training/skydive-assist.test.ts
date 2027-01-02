/** UMA ASSIST 요약(B18): 복사하는 글 전체를 고정한다. 새 값이 늘면 여기가 깨진다 */
import { describe, expect, it } from 'vitest';
import {
  ASSIST_GUIDE,
  assistJson,
  assistSummary,
  assistText,
  replay,
  type AssistInput,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';

const state = (...bodies: TrainingEntryBody[]) =>
  replay(bodies.map((b, i) => ({ ...b, key: `k${i}`, at: i, seq: i + 1 }) as TrainingEntry));
const hud = (dateText: string, stats: (number | null)[], skillPt: number | null) =>
  ({
    kind: 'hud',
    dateText,
    turnsLeft: 12,
    stats,
    skillPt,
    moodText: '양호',
    energy: 70,
  }) as TrainingEntryBody;
const RUN = state(
  { kind: 'deck-seen', deck: {} } as TrainingEntryBody,
  hud('주니어급 1월 전반', [90, 80, 85, 70, 75], 120),
  hud('클래식급 4월 후반', [820, 410, 600, 250, 425], 340),
);
const input = (over: Partial<AssistInput> = {}): AssistInput => ({
  state: RUN,
  scenario: { id: 'mujinto', nameKo: '무인도' },
  factorRun: false,
  supportTypes: ['speed', 'speed', 'wit', 'wit', 'friend', null],
  ptSpent: false,
  advice: {
    pick: { kind: 'training', stat: 'speed' },
    alt: { kind: 'race', entry: false, raceId: null, races: ['청엽상'] },
  },
  hints: [
    { id: '200762', name: '외장 탱크', grade: 'required' },
    { id: '200012', name: '좋은 출발', grade: 'nice' },
  ],
  gimmicks: [{ id: 'g1', name: '건설 계획 고르기', origin: 'default' }],
  ...over,
});
const text = (over?: Partial<AssistInput>) => assistText(assistSummary(input(over)));

describe('UMA ASSIST 요약', () => {
  it('복사하는 글', () => {
    expect(text()).toBe(
      [
        'UMA ASSIST 요약 (읽기 전용, 한국 서버)',
        '시나리오: 무인도',
        '목적: 본육성',
        '덱 유형: 스피드 2, 지능 2, 친구 1, 모름 1',
        '시기: 클래식 4월 후반 (32턴)',
        '목표 레이스까지: 12턴',
        '체력: 70%',
        '의욕: 양호',
        '스탯: 스피드 820, 스태미나 410, 파워 600, 근성 250, 지능 425',
        '스킬 Pt: 340',
        '앱의 추천: 스피드 훈련',
        '앱의 대안: 레이스 (청엽상)',
        '남은 필수·핵심 힌트: 외장 탱크',
        '지금 기믹: 건설 계획 고르기',
      ].join('\n'),
    );
  });

  it('JSON은 같은 값을 숫자와 id로 담고, 지난 턴도 넣는다', () => {
    expect(JSON.parse(assistJson(assistSummary(input())))).toEqual({
      format: 'uma-assist',
      version: 1,
      scenario: { id: 'mujinto', name: '무인도' },
      purpose: 'main',
      deckTypes: { speed: 2, wit: 2, friend: 1, unknown: 1 },
      joinedTurn: null,
      turns: [
        {
          turn: 1,
          guessed: false,
          turnsLeft: 12,
          energy: 70,
          mood: 'good',
          stats: [90, 80, 85, 70, 75],
          skillPt: 120,
        },
        {
          turn: 32,
          guessed: false,
          turnsLeft: 12,
          energy: 70,
          mood: 'good',
          stats: [820, 410, 600, 250, 425],
          skillPt: 340,
        },
      ],
      advice: {
        pick: { kind: 'training', stat: 'speed' },
        alt: { kind: 'race', entry: false, raceId: null, races: ['청엽상'] },
      },
      hints: [{ id: '200762', name: '외장 탱크', grade: 'required' }],
      gimmicks: [{ id: 'g1', name: '건설 계획 고르기' }],
      editedGimmicks: 0,
    });
  });

  it('모르는 값은 0이 아니라 모름이다', () => {
    const t = text({
      state: state(
        { kind: 'deck-seen', deck: {} } as TrainingEntryBody,
        hud('클래식급 4월 후반', [820, null, 600, 250, 425], null),
      ),
      scenario: null,
      supportTypes: [],
      advice: null,
      hints: null,
      gimmicks: null,
    });
    for (const line of [
      '시나리오: 모름',
      '덱 유형: 모름',
      '스태미나 모름',
      '스킬 Pt: 모름',
      '앱의 추천: 모름',
      '남은 필수·핵심 힌트: 모름',
      '지금 기믹: 모름',
    ])
      expect(t).toContain(line);
    expect(t).not.toContain('앱의 대안');
    expect(t).not.toMatch(/(^|\D)0(\D|$)/);
  });

  it('추천이 없는 것과 모르는 것, 힌트가 없는 것과 모르는 것을 가른다', () => {
    const t = text({ advice: { pick: null, alt: null }, hints: [], gimmicks: [] });
    expect(t).toContain('앱의 추천: 없음');
    expect(t).toContain('남은 필수·핵심 힌트: 없음');
    expect(t).toContain('지금 기믹: 없음');
  });

  it('스킬을 산 뒤 다시 읽지 못한 스킬 Pt와 앞 턴에서 이어 온 값은 모름이다', () => {
    expect(text({ ptSpent: true })).toContain('스킬 Pt: 모름');
    const carried = state(
      hud('클래식급 4월 전반', [800, 410, 600, 250, 425], 300),
      hud('클래식급 4월 후반', [820, null, 600, 250, 425], null),
    );
    expect(carried.turns.at(-1)!.stats[1]).toBe(410);
    expect(text({ state: carried })).toContain('스태미나 모름');
  });

  it('인자작은 남은 힌트를 모두, 이어받은 육성은 그렇다고 적는다', () => {
    const t = text({
      factorRun: true,
      state: state(hud('클래식급 4월 후반', [820, 410, 600, 250, 425], 340)),
    });
    expect(t).toContain('목적: 인자작');
    expect(t).toContain('남은 힌트(32턴부터 읽어 이미 받았을 수 있음): 외장 탱크, 좋은 출발');
  });

  it('읽은 글자 원문, 카드, 부모, 직접 적은 기믹 이름은 나가지 않는다', () => {
    const SECRET = '닉네임홍길동';
    const s = state(
      {
        kind: 'deck',
        deck: { scenario: SECRET, trainee: '100101', supports: ['30001'], parents: ['100201'] },
      } as TrainingEntryBody,
      hud('클래식급 4월 후반', [820, 410, 600, 250, 425], 340),
      { kind: 'event', title: SECRET, choices: [SECRET] },
    );
    const summary = assistSummary(
      input({
        state: s,
        gimmicks: [
          { id: SECRET, name: SECRET, origin: 'user' },
          { id: 'g1', name: SECRET, origin: 'edited' },
        ],
      }),
    );
    const all = assistText(summary) + assistJson(summary);
    for (const x of [SECRET, '100101', '30001', '100201', '클래식급']) expect(all).not.toContain(x);
    expect(assistText(summary)).toContain('지금 기믹: 직접 고친 기믹 2개(이름은 뺌)');
  });

  describe('저장 기록이 망가졌을 때(백업 복원 등)', () => {
    const SECRET = 'C:\\Users\\홍길동\\memo.txt';
    const all = (over: Partial<AssistInput>) => {
      const summary = assistSummary(input(over));
      return { summary, text: assistText(summary) + assistJson(summary) };
    };

    it('숫자 칸의 글자와 셀 수 없는 수는 모름이다', () => {
      const set = state({
        kind: 'set-turn',
        turn: 32,
        stats: [820, 410, 600, 250, 425],
        skillPt: SECRET,
      } as unknown as TrainingEntryBody);
      expect(all({ state: set }).text).not.toContain('홍길동');

      const last = RUN.turns.at(-1)!;
      const broken = {
        ...last,
        turn: SECRET,
        turnsLeft: SECRET,
        energy: Infinity,
        mood: SECRET,
        stats: [SECRET, NaN, '600', 250, { a: SECRET }],
        skillPt: SECRET,
      } as unknown as typeof last;
      const { summary, text: out } = all({ state: { ...RUN, turns: [broken] } });
      expect(summary.turns).toEqual([
        {
          turn: null,
          guessed: false,
          turnsLeft: null,
          energy: null,
          mood: null,
          stats: [null, null, null, 250, null],
          skillPt: null,
        },
      ]);
      expect(out).not.toContain('홍길동');
      expect(out).not.toContain('undefined');
    });

    it('이어받은 턴도 숫자일 때만 적는다', () => {
      const first = { ...RUN.turns[1]!, turn: '32홍길동' } as unknown as (typeof RUN.turns)[0];
      const { startSeen: _, ...rest } = RUN;
      const { summary, text: out } = all({ state: { ...rest, turns: [first] } });
      expect(summary.joinedTurn).toBeNull();
      expect(out).not.toContain('홍길동');
    });

    it('모르는 행동, 스탯, 유형, 등급, id는 담지 않는다', () => {
      type Pick = NonNullable<AssistInput['advice']>['pick'];
      const of = (pick: unknown) =>
        all({ advice: { pick: pick as Pick, alt: null } }).summary.advice!.pick;
      expect(of({ kind: SECRET })).toBeNull();
      expect(of({ kind: 'toString' })).toBeNull();
      expect(of({ kind: 'training', stat: SECRET })).toBeNull();
      expect(of({ kind: 'press', stats: [SECRET] })).toBeNull();
      expect(of({ kind: 'press', stats: ['wit', SECRET] })).toEqual({
        kind: 'press',
        stats: ['wit'],
      });
      for (const raceId of [SECRET, '123456789012', 7])
        expect(of({ kind: 'race', entry: true, raceId, races: [] })).toEqual({
          kind: 'race',
          entry: true,
          raceId: null,
          races: [],
        });
      const { summary, text: out } = all({
        factorRun: true,
        supportTypes: [SECRET, 'toString', 'wit'] as unknown as AssistInput['supportTypes'],
        hints: [
          { id: SECRET, name: SECRET, grade: 'core' },
          { id: '200762', name: '외장 탱크', grade: SECRET },
        ] as unknown as AssistInput['hints'],
      });
      expect(summary.deckTypes).toEqual({ unknown: 2, wit: 1 });
      expect(summary.hints).toEqual([{ id: '200762', name: '외장 탱크', grade: null }]);
      expect(out).not.toContain('홍길동');
    });
  });

  it('행동마다 이름이 있다', () => {
    const pick = (p: NonNullable<AssistInput['advice']>['pick']) =>
      /앱의 추천: (.+)/.exec(text({ advice: { pick: p, alt: null } }))![1];
    expect(pick({ kind: 'press', stats: ['speed', 'wit'] })).toBe('스피드·지능 훈련 눌러 보기');
    expect(pick({ kind: 'rest' })).toBe('휴식');
    expect(pick({ kind: 'outing' })).toBe('외출');
    expect(pick({ kind: 'infirmary' })).toBe('양호실');
    expect(pick({ kind: 'special' })).toBe('섬 특훈');
    expect(pick({ kind: 'race', entry: true, raceId: '1', races: [] })).toBe('출주표의 레이스');
    expect(pick({ kind: 'race', entry: true, raceId: '1', races: ['청엽상'] })).toBe(
      '출주표의 레이스 (청엽상)',
    );
    expect(
      pick({ kind: 'race', entry: false, raceId: null, races: ['가', '나', '다', '라'] }),
    ).toBe('레이스 (가, 나, 다 외 1개)');
  });

  it('턴을 읽기 전에는 시기를 모름으로 두고, 짐작한 턴과 파이널즈를 적는다', () => {
    expect(text({ state: state() })).toContain('시기: 모름');
    const at = (turn: number, guessed?: true) =>
      text({
        state: {
          ...RUN,
          turns: [{ ...RUN.turns.at(-1)!, turn, ...(guessed ? { guessed } : {}) }],
        },
      });
    expect(at(0)).toContain('시기: 모름');
    expect(at(74)).toContain('시기: 파이널즈 2 (74턴)');
    expect(at(32, true)).toContain('시기: 클래식 4월 후반 (32턴, 짐작)');
  });
});

describe('로컬 지침', () => {
  it('읽는 법과 지킬 것이 있고, 주소나 경로는 없다', () => {
    for (const word of ['모름', '0과', '조작', '확률', '출주표', '한국 서버', '닉네임'])
      expect(ASSIST_GUIDE).toContain(word);
    expect(ASSIST_GUIDE).not.toMatch(/https?:|[A-Za-z]:[\\/]|\/home|\/Users/);
  });
});
