/**
 * AI에게 보내는 글(TRN-17). 글 전체를 고정한다: 이 시험이 깨지면 보내는 값이 달라진 것이다. 새 값이 개인정보가 아닌지 확인하고
 * `docs/tasks/T23-ai-advice.md`의 '보내는 것'과 화면의 동의 문구를 함께 고친다
 */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import type { Race } from '@uma/schema/data';
import {
  STYLED_SCENARIOS,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from '../training-advice/index.ts';
import { replay, type MissingHint, type SkillDictionary } from '../training/index.ts';
import { askRequest, type AskInput } from './index.ts';

const face = (
  type: TrainingPartner['type'],
  x: Partial<TrainingPartner> = {},
): TrainingPartner => ({
  type,
  bond: 90,
  band: 'orange',
  hint: false,
  friendship: false,
  ...x,
});
const press = (
  selected: TrainingMenuRead['selected'],
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains: [30, 0, 12, 0, 0],
  skillPt: 5,
  failRate: 0,
  partners: [],
  hintButtons: [false, false, false, false, true],
  friendshipButtons: [true, false, false, false, false],
  ...x,
});
const race = (id: string, nameKo: string, grade: Race['grade'], x: Partial<Race> = {}) =>
  ({
    id,
    nameKo,
    grade,
    terrain: 'turf',
    distance: 1600,
    schedule: [{ year: 2, month: 4, half: 1 }], // 31턴
    ...x,
  }) as unknown as Race;
const miss = (skillId: string): MissingHint => ({
  skillId,
  cards: [],
  training: true,
  event: false,
  gone: false,
  planned: false,
  grade: null,
});
/** 보내면 안 되는 것. 상태의 곳곳에 넣어 둔다 */
const SECRET = '비밀닉네임777';
const state = {
  ...replay([]),
  deck: {
    ...replay([]).deck,
    trainee: '109701',
    supports: ['s1', 's2', null, null, null, null],
    parents: [SECRET, SECRET],
  },
  current: { title: SECRET, choices: [SECRET] },
  turns: [{ dateText: SECRET }],
  individuals: [SECRET],
} as unknown as AdviceInput['state'];

const advice = (x: Partial<AdviceInput> = {}, t: Partial<AdviceTurn> = {}): AdviceInput => ({
  state,
  turn: {
    turn: 31,
    turnsLeft: 5,
    stats: [600, 500, null, 300, 400],
    skillPt: 120,
    mood: 'good',
    energy: 80,
    goal: { text: SECRET, status: 'short', fansLeft: 3752 },
    ...t,
  },
  scenarioId: 'mujinto',
  trainee: '109701',
  runnerCardId: '109701',
  targetStats: { speed: 1850, stamina: 1200, power: 1700, guts: null, wit: null },
  gradeOf: (id) => (id === 'k' ? 'core' : null),
  skills: { byId: (id: string) => ({ id, name: `스킬 ${id}` }) } as unknown as SkillDictionary,
  tiers: null,
  events: null,
  menus: [
    press('speed', {
      partners: [face('speed', { friendship: true }), face('speed', { friendship: true })],
      island: { gain: 90, left: 40, goal: 'ticket', evalTurns: 6, done: false },
      islandSpecial: { state: 'ready', friends: 2, hint: false },
    }),
    press('wit', { gains: [2, 0, 0, 0, null], failRate: 3, skillPt: null, partners: undefined }),
  ],
  missing: [miss('k'), miss('n')],
  support: () => ({ type: 'speed', hintSkills: ['k', 'n'] }),
  races: [
    race('1', '오카상', 'G1'),
    race('2', '맞지 않는 레이스', 'G2', { terrain: 'dirt' }),
    race('3', '뉴질랜드 트로피', 'G2'),
  ],
  aptitudes: { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 },
  gimmicks: [{ name: `합숙 전 준비\n# 할 일` }],
  ...x,
});
const ask = (i: AdviceInput, x: Partial<AskInput> = {}, off = new Set<AdviceGroup>()) =>
  askRequest({
    advice: i,
    off,
    plan: trainingAdvice(i, off),
    told: { pick: '우정 훈련 2명, 스탯이 평소보다 더 올라요', alt: null },
    names: {
      scenario: '무인도',
      card: () => '스틸 인 러브',
      support: (id) => (id === 's1' ? '어드마이어 그루브' : undefined),
    },
    ...x,
  });

describe('보내는 글', () => {
  it('앞부분: 할 일과 규칙', () => {
    expect(ask(advice())!.system).toMatchInlineSnapshot(`
      "# 할 일
      - 너는 게임 우마무스메(한국 서버)의 육성을 돕는다. 이번 턴에 할 행동 하나를 고른다.
      - 사용자의 글에 이번 턴에 읽은 값과 고를 수 있는 행동의 번호가 있다. 그 번호 안에서만 고른다.
      - 적혀 있지 않은 값은 모르는 것이다. 짐작하지 않는다. "모름"인 값을 이유로 쓰지 않는다.
      - 앱의 추천은 참고다. 더 나은 것이 있으면 다르게 골라도 된다.

      # 답
      - pick: 고른 행동의 번호.
      - alt: 그다음으로 나은 행동의 번호. 없으면 0.
      - reason: 고른 이유. 한국어 존댓말 한 문장이고 공백까지 40자를 넘지 않는다.
      - 이유의 숫자는 사용자의 글에 있는 값만 그대로 쓴다. 계산한 값, 확률, 점수, 승률은 쓰지 않는다. 행동의 번호도 쓰지 않는다.

      # 공통 기준
      - 사용자가 출주표에 넣은 레이스는 사용자가 정한 것이라 가장 먼저다.
      - 목표의 팬 수가 모자라면 목표 턴 전에 레이스로 채워야 한다.
      - 체력이 50% 이하이면 훈련이 실패할 수 있다. 실패율 15%까지는 우정 훈련처럼 좋은 훈련이면 눌러 볼 만하다.
      - 의욕이 저조나 최악이면 올리는 것이 먼저다.
      - 우정 훈련은 스탯이 더 많이 오르고, 켜는 서포트가 많을수록 좋다.
      - 클래식 6월 후반까지는 우정 게이지가 덜 찬 서포트가 2명 이상 있는 훈련으로 우정을 쌓는다.
      - 힌트 표시는 힌트를 줄 수 있다는 뜻이다. 어느 스킬이 나올지는 알 수 없다.
      - 스탯은 상한까지만 오른다. 훈련의 상승량 가운데 상한을 넘는 만큼은 받지 못한다. 상한에 닿은 스탯의 훈련도 우정 훈련, 힌트, 스킬 Pt 때문에 좋을 수 있다.
      - 양호실은 켜져 있을 때만 고를 수 있는 행동에 있고 상태 이상을 고친다. 되도록 빨리 고치는 것이 좋지만 두어도 되는 것도 있다. 어떤 상태 이상인지는 모른다.
      - 레이스를 여러 턴 이어 나가면 의욕이나 스탯이 떨어질 수 있다. 해마다 12월 후반의 레이스는 괜찮다.

      # 육성 목적
      - 본육성이다. 목표에 모자란 스탯을 채우는 훈련이 스킬 Pt만 많은 훈련보다 먼저다.
      - 목표 스탯은 육성이 끝날 때의 값이다. 지금 모자란 것은 당연하다.

      # 시나리오 규칙
      - 발전 Pt는 훈련과 레이스로 얻고 휴식으로는 얻지 못한다. 평가회 전에 건설 계획을 채운다.
      - 평가회는 데뷔하는 턴, 주니어 12월 후반, 클래식 6월·12월 후반, 시니어 6월 후반의 행동 뒤에 열리고 체력 20~30, 모든 스탯, 스킬 Pt를 준다. 육성이 끝날 때도 모든 스탯과 스킬 Pt가 오른다.
      - 섬 특훈은 실패하지 않고 체력을 쓰지 않는다. 우정 훈련이 3명 이상 모였을 때 쓰면 좋다.
      - 데뷔 전에는 우정을 쌓을 서포트가 2명 이상인 훈련이 우정 훈련보다 먼저다. 본육성이면 주니어 12월 후반까지도 우정 훈련을 켜는 서포트가 1명뿐인 훈련보다 먼저다.
      - 특훈권은 시니어 6월까지 한 장만 가질 수 있어, 있는데 새로 얻으면 버려진다. 클래식 여름 합숙이 시작되면 사라진다.
      - 클래식 여름 합숙 뒤로 계획을 이미 채웠고 우정 훈련이 3명보다 적으면 특훈권을 다음 계획에 남긴다.
      - 시니어 여름 합숙 전에도 우정 훈련이 3명보다 적으면 한 장을 남긴다. 클래식 여름 합숙 전에는 남기지 않는다.
      - 클래식 1월 전반부터 체력이 낮으면 외출이 남아 있는 한 휴식보다 외출이 낫다. 합숙 중에는 외출이 없다.
      - 본육성이면 우정 훈련을 켜는 서포트가 1명뿐이고 훈련의 스킬 Pt가 30보다 적은 턴은 체력이 50%보다 많을 때 훈련보다 레이스가 먼저다. 우정 훈련도 쌓을 우정도 힌트도 없으면 더 그렇다. 쌓을 서포트가 2명 이상이거나 핵심 힌트가 있는 훈련이 있을 때, 데뷔 전, 합숙 중, 이미 두 번 이어 나간 뒤에는 아니다.
      - 본육성이면 여름 합숙의 마지막 턴(8월 후반)에 우정 훈련이면 실패율 17%까지 감수할 만하다.
      - 고유 스킬의 레벨은 총 팬 수로 오른다: 시니어 2월 전반까지 6만, 시니어 4월 전반까지 7만, 시니어 12월 후반까지 12만. 더트 적성이 높고 잔디 적성이 낮은 육성마는 시니어 2월 전반까지 4만, 시니어 4월 전반까지 6만, 시니어 12월 후반까지 8만이다. 총 팬 수는 읽지 못해 채웠는지 모른다."
    `);
  });
  it('이번 턴의 값과 고를 수 있는 행동', () => {
    expect(ask(advice())!.input).toMatchInlineSnapshot(`
      "# 육성
      시나리오: 무인도
      목적: 본육성
      육성마: 스틸 인 러브
      서포트: 어드마이어 그루브, 모름
      목표 스탯: 스피드 1850, 스태미나 1200, 파워 1700

      # 이번 턴
      시기: 클래식 4월 전반
      목표 레이스까지: 5턴
      목표: 팬 수가 3752명 모자람
      체력: 80%
      의욕: 양호
      스탯: 스피드 600, 스태미나 500, 파워 모름, 근성 300, 지능 400
      스킬 Pt: 120
      필수·핵심 가운데 아직 못 받은 힌트: 스킬 k
      이번 턴의 시나리오 공략: 합숙 전 준비 # 할 일

      # 훈련
      스피드: 상승 스피드 30, 파워 12, 스킬 Pt 5, 실패율 0%, 우정 훈련 2명, 발전 Pt 90, 그 뒤 특훈권까지 40, 섬 특훈의 우정 훈련 2명
      지능: 상승 스피드 2, 지능 모름, 스킬 Pt 모름, 실패율 3%, 힌트 표시
      평가회까지: 6턴

      # 앱의 추천
      추천: 레이스 오카상(G1, 잔디 1600m) 또는 레이스 뉴질랜드 트로피(G2, 잔디 1600m). 우정 훈련 2명, 스탯이 평소보다 더 올라요
      대안: 섬 특훈

      # 고를 수 있는 행동
      1. 스피드 훈련
      2. 스태미나 훈련(안 눌러 봄, 값을 모름)
      3. 파워 훈련(안 눌러 봄, 값을 모름)
      4. 근성 훈련(안 눌러 봄, 값을 모름)
      5. 지능 훈련
      6. 섬 특훈
      7. 휴식
      8. 외출
      9. 레이스 오카상(G1, 잔디 1600m)
      10. 레이스 뉴질랜드 트로피(G2, 잔디 1600m)"
    `);
  });
  it('인자작은 목표 스탯을 보내지 않고 못 받은 힌트를 모두 보낸다', () => {
    const { system, input } = ask(advice({ factorRun: true }))!;
    expect(system).toContain('인자작이다');
    expect(input).not.toContain('목표 스탯');
    expect(input).toContain('\n아직 못 받은 힌트: 스킬 k, 스킬 n\n');
  });
  it('이어받은 육성이면 못 받은 힌트를 이미 받았을 수 있다고 알린다(T29)', () => {
    const turns = [{ turn: 32, dateText: '클래식급 4월 후반' }] as never;
    expect(ask(advice({ state: { ...state, turns } }))!.input).toContain(
      '아직 못 받은 힌트(육성 중간부터 읽어 이미 받았을 수 있음): 스킬 k',
    );
  });
  it('못 읽은 값은 모름이고, 목표의 주자가 아니면 목표 스탯이 없다', () => {
    const none = { energy: null, mood: null, skillPt: null, turnsLeft: null, goal: undefined };
    const i = advice({ trainee: 'x', menus: [], gimmicks: [], missing: [] }, none);
    expect(ask(i, { told: { pick: null, alt: null } })!.input).toMatchInlineSnapshot(`
      "# 육성
      시나리오: 무인도
      목적: 본육성
      육성마: 스틸 인 러브
      서포트: 어드마이어 그루브, 모름

      # 이번 턴
      시기: 클래식 4월 전반
      목표 레이스까지: 모름
      체력: 모름
      의욕: 모름
      스탯: 스피드 600, 스태미나 500, 파워 모름, 근성 300, 지능 400
      스킬 Pt: 모름

      # 고를 수 있는 행동
      1. 스피드 훈련(안 눌러 봄, 값을 모름)
      2. 스태미나 훈련(안 눌러 봄, 값을 모름)
      3. 파워 훈련(안 눌러 봄, 값을 모름)
      4. 근성 훈련(안 눌러 봄, 값을 모름)
      5. 지능 훈련(안 눌러 봄, 값을 모름)
      6. 휴식
      7. 외출
      8. 레이스 오카상(G1, 잔디 1600m)
      9. 레이스 뉴질랜드 트로피(G2, 잔디 1600m)"
    `);
  });
  it('읽은 상한과 켜진 양호실도 보낸다. 모르거나 꺼졌으면 적지 않는다(T31)', () => {
    const i = advice();
    const at = (x: Partial<AdviceTurn>) => ask({ ...i, turn: { ...i.turn!, ...x } })!.input;
    const known = at({ statCaps: [1850, null, null, null, 1200], infirmary: true });
    expect(known).toContain('\n스탯 상한: 스피드 1850, 지능 1200\n');
    expect(known).toMatch(/\n\d+\. 양호실(\n|$)/);
    for (const x of [{}, { statCaps: [null, null, null, null, null], infirmary: false }])
      expect(at(x)).toBe(ask(i)!.input);
  });
  it('원문, 닉네임, 부모, 기록은 어디에도 없다', () => {
    for (const factorRun of [true, false]) {
      const { schema, system, input, facts } = ask(advice({ factorRun }))!;
      expect(JSON.stringify({ schema, system, input, facts })).not.toContain('비밀');
    }
  });
  it('덜 읽은 것은 아는 데까지만 말한다', () => {
    const line = (x: Partial<TrainingMenuRead>) =>
      ask(advice({ menus: [press('speed', x)] }))!.input.match(/^스피드: .*$/m)![0];
    expect(line({ partners: undefined })).toContain('우정 훈련(서포트가 몇 명인지 모름)');
    const unread = [null, false, false, false, false];
    expect(line({ partners: undefined, friendshipButtons: unread })).toContain(
      '우정 훈련인지 모름',
    );
    const goal = { text: null, status: 'short' as const, fansLeft: null };
    expect(ask(advice({}, { goal }))!.input).toContain('목표: 팬 수가 모자람(몇 명인지 모름)\n');
  });
  it('눌러 본 섬 특훈의 상승량도 읽은 만큼 보낸다', () => {
    const at = (specialGains: AdviceInput['specialGains']) =>
      ask(advice({ specialGains }))!
        .input.split('\n')
        .filter((l) => l.startsWith('섬 특훈('));
    expect(at({ gains: [32, 24, null, 0, 34], skillPt: 45, buildPt: 88 })).toEqual([
      '섬 특훈(눌러 봄): 상승 스피드 32, 스태미나 24, 파워 모름, 지능 34, 스킬 Pt 45, 발전 Pt 88',
    ]);
    expect(at({ gains: [32, 24, 1, 1, 34], skillPt: null })).toEqual([
      '섬 특훈(눌러 봄): 상승 스피드 32, 스태미나 24, 파워 1, 근성 1, 지능 34, 스킬 Pt 모름',
    ]);
    expect(at(null)).toEqual([]);
  });
  it('안 눌러 본 훈련도 단추로 안 우정 훈련과 힌트 표시는 알린다', () => {
    const friendshipButtons = [true, false, true, false, false];
    const { input } = ask(advice({ menus: [press('speed', { friendshipButtons })] }))!;
    expect(input).toContain('\n파워(안 눌러 봄): 우정 훈련\n지능(안 눌러 봄): 힌트 표시\n');
  });
  it('누른 훈련의 힌트 표시도 남은 핵심 힌트와 관계없이 보이는 대로 알린다', () => {
    const line = (x: Partial<TrainingMenuRead>) =>
      ask(advice({ missing: [], menus: [press('wit', x)] }))!.input.match(/^지능: .*$/m)![0];
    expect(line({})).toMatch(/힌트 표시$/);
    expect(line({ hintButtons: [false, false, false, false, false] })).not.toContain('힌트');
    expect(line({ hintButtons: undefined, partners: undefined })).toContain('힌트 표시 모름');
  });
  it('기믹 이름은 한 줄이고 길면 자른다', () => {
    const long = ask(advice({ gimmicks: [{ name: '가'.repeat(100) }] }))!.input;
    expect(long).toContain(`공략: ${'가'.repeat(40)}…\n`);
    expect(ask(advice())!.input).toContain('공략: 합숙 전 준비 # 할 일\n');
    // 글자가 반으로 잘리지 않는다
    const emoji = ask(advice({ gimmicks: [{ name: `${'가'.repeat(39)}🐴🐴` }] }))!.input;
    expect(emoji).toContain(`${'가'.repeat(39)}🐴…\n`);
  });
});

describe('앞부분은 턴이 바뀌어도 같다', () => {
  it('턴의 값과 행동의 수가 달라도 앞부분과 답의 모양이 같다', () => {
    const a = ask(advice())!;
    const b = ask(advice({ menus: [], races: [], gimmicks: [] }, { turn: 40, energy: 3 }))!;
    expect(b.input).not.toBe(a.input);
    expect(b.actions.length).not.toBe(a.actions.length);
    expect(b.system).toBe(a.system);
    expect(JSON.stringify(b.schema)).toBe(JSON.stringify(a.schema));
  });
  it('추천에 규칙이 있는 시나리오는 모두 여기에도 있고, 모르는 시나리오는 모른다고 한다', () => {
    const none = '이 시나리오의 규칙은 확인하지 못했다';
    for (const scenarioId of STYLED_SCENARIOS)
      expect(ask(advice({ scenarioId }))!.system).not.toContain(none);
    for (const scenarioId of [null, 'onsen'])
      expect(ask(advice({ scenarioId }))!.system).toContain(none);
  });
  it('육성 실황에서 모은 원칙은 앞부분의 끝에 붙는다. 없으면 자리도 없다', () => {
    const criteria = [
      { when: '시니어', situation: '우정 3명 이상', action: '섬 특훈', reason: '스탯이 많다' },
      { situation: '체력이 낮음', action: '휴식', avoid: '훈련' },
    ];
    expect(ask(advice())!.system).not.toContain('육성 실황');
    const { system } = ask(advice(), { criteria })!;
    expect(system.split('\n\n').at(-1)).toBe(
      '# 육성 실황에서 모은 원칙\n- 시니어, 우정 3명 이상: 섬 특훈. 이유: 스탯이 많다\n- 체력이 낮음: 휴식. 하지 말 것: 훈련',
    );
  });
});

describe('고를 수 있는 행동', () => {
  const list = (x?: Partial<AdviceInput>, t?: Partial<AdviceTurn>, ...off: AdviceGroup[]) =>
    ask(advice(x, t), {}, new Set(off))?.actions.map((a) =>
      a.kind === 'training' ? a.stat : a.kind === 'race' ? `race:${a.race?.id ?? '?'}` : a.kind,
    ) ?? null;
  const T = ['speed', 'stamina', 'power', 'guts', 'wit'];
  it('할 수 없는 행동은 넣지 않는다', () => {
    expect(list()).toEqual([...T, 'special', 'rest', 'outing', 'race:1', 'race:3']);
    // 개선문에는 휴식이 없고, 외출은 체력을 채우는 때만 있다. 원정 중에는 레이스가 없다
    expect(list({ scenarioId: 'larc', menus: [] })).toEqual([...T, 'race:1', 'race:3']);
    expect(list({ scenarioId: 'larc', menus: [] }, { turn: 35 })).toEqual([...T, 'outing']);
    const camp = [
      race('9', '합숙 레이스', 'G3', { schedule: [{ year: 2, month: 7, half: 1 }] } as never),
    ];
    expect(list({ scenarioId: 'larc', menus: [], races: camp }, { turn: 37 })).toEqual(T);
    expect(list({ scenarioId: 'ura', menus: [], races: camp }, { turn: 37 })).toEqual([
      ...T,
      'rest',
      'race:9',
    ]);
  });
  it('출주표의 레이스는 적성과 관계없이 맨 앞이고 한 번만 나온다', () => {
    const entered = (raceId: string) => ({ state: { ...state, entries: [{ turn: 31, raceId }] } });
    const races = (raceId: string) => list(entered(raceId))!.filter((x) => x.startsWith('race'));
    expect(races('2')).toEqual(['race:2', 'race:1', 'race:3']);
    expect(races('3')).toEqual(['race:3', 'race:1']);
    expect(races('없음')).toEqual(['race:?', 'race:1', 'race:3']);
    expect(ask(advice(entered('3')))!.input).toContain(
      '뉴질랜드 트로피(G2, 잔디 1600m), 사용자가 출주표에 넣음',
    );
  });
  it('끈 종류의 행동은 넣지 않는다. 고를 수 없는 턴이면 묻지 않는다', () => {
    expect(list({}, {}, 'condition', 'race', 'scenario')).toEqual(T);
    for (const t of [{ turnsLeft: 0 }, { turn: 73 }, { turn: 0 }]) expect(list({}, t)).toBeNull();
    expect(ask(advice({ turn: null }))).toBeNull();
  });
  it('앱의 추천은 번호 없이 행동의 이름으로 알린다', () => {
    const told = (x: Partial<AdviceInput>) =>
      ask(advice(x, { goal: undefined }), { told: { pick: null, alt: null } })!.input.match(
        /추천: .*/,
      )?.[0];
    const ready = { state: 'ready' as const, friends: 3, hint: false };
    expect(told({ menus: [press('speed', { islandSpecial: ready })] })).toBe('추천: 섬 특훈');
    expect(told({ menus: [press('speed')] })).toBe('추천: 스피드 훈련');
    const lit = press('wit', { friendshipButtons: [true, true, false, false, false] });
    expect(told({ scenarioId: null, menus: [lit] })).toBe(
      '추천: 스피드 훈련(안 눌러 봄, 값을 모름) 또는 스태미나 훈련(안 눌러 봄, 값을 모름)',
    );
  });
});
