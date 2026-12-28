/**
 * 실제 턴마다의 추천과 대안(TRN-13 4단계). 규칙을 바꾸면 어느 턴이 달라졌는지 여기서 바로 보인다.
 * 눌러 본 훈련은 실기기 캡처의 정답(`truth-130`·`truth-132`), 체력·스탯은 인식기가 그 캡처에서 낸 값, 목표 칸은
 * `truth-goal`, 시기·의욕은 화면을 보고 적은 것이다. 체력이 null인 턴은 지능을 고른 캡처뿐이라 훈련 전의 체력을 알 수 없다
 */
import { describe, expect, it } from 'vitest';
import {
  trainingAdvice,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from '@uma/domain/training-advice';
import { parseMood, replay } from '@uma/domain/training';
import truthGoal from '../../../../../fixtures/capture/truth-goal.json';
import truth130 from '../../../../../fixtures/capture/tablet/truth-130.json';
import truth132 from '../../../../../fixtures/capture/tablet/truth-132.json';
import truth143 from '../../../../../fixtures/capture/tablet/truth-143.json';
import cards from '../../../../data/generated/cards.json';
import races from '../../../../data/generated/races.json';
import { planViews } from './view.ts';

type Turn = [
  set: 130 | 132 | 143,
  captures: string[],
  turn: number,
  turnsLeft: number,
  energy: number | null,
  mood: string,
  stats: number[],
];
// prettier-ignore
const TURNS: Turn[] = [
  [130, ["01"], 2, 10, 100, '보통', [171, 170, 119, 125, 135]],
  [130, ["05"], 4, 8, 60, '보통', [191, 178, 141, 128, 138]],
  [130, ["08", "09"], 8, 4, 90, '보통', [213, 192, 147, 135, 147]],
  [130, ["10"], 9, 3, 71, '보통', [213, 213, 147, 143, 147]],
  [130, ["11"], 11, 1, 30, '보통', [237, 213, 166, 158, 147]],
  [130, ["14"], 13, 13, 100, '보통', [251, 247, 176, 172, 157]],
  [130, ["16"], 15, 11, 60, '보통', [274, 270, 177, 186, 167]],
  [130, ["18", "19"], 17, 9, 70, '보통', [297, 276, 177, 188, 190]],
  [130, ["22"], 18, 8, 49, '저조', [345, 276, 182, 183, 190]],
  [130, ["23", "24"], 19, 7, 61, '저조', [345, 279, 197, 183, 190]],
  [130, ["25"], 23, 3, 49, '보통', [351, 348, 209, 203, 200]],
  [130, ["26", "27"], 25, 1, 95, '보통', [450, 383, 237, 224, 244]],
  [132, ["25_power_a"], 25, 1, 95, '보통', [450, 383, 237, 224, 244]],
  [132, ["28_guts", "28_power"], 28, 3, 80, '보통', [565, 427, 270, 245, 298]],
  [132, ["29_power"], 29, 2, 60, '보통', [565, 487, 270, 270, 298]],
  [132, ["30_power"], 30, 1, 65, '보통', [598, 511, 287, 278, 320]],
  [132, ["33_speed"], 33, 1, 91, '양호', [636, 579, 298, 300, 341]],
  [132, ["35_speed", "35_power", "35_guts"], 35, 9, 100, '양호', [660, 583, 302, 304, 377]],
  [132, ["37_camp"], 37, 7, 82, '양호', [716, 612, 347, 326, 400]],
  [132, ["46_wit"], 46, 7, null, '최상', [773, 704, 414, 363, 451]],
  [132, ["48_wit"], 48, 5, null, '최상', [867, 745, 446, 375, 489]],
  [132, ["50_speed", "50_power"], 50, 3, 100, '최상', [1052, 816, 536, 426, 555]],
  [132, ["51_guts"], 51, 2, 78, '최상', [1118, 822, 551, 428, 555]],
];
const GOALS = truthGoal.goals as Record<string, AdviceTurn['goal']>;
/** 스틸 인 러브(잔디·마일·중거리 A). 덱은 모르는 것으로 두어 힌트의 이유는 나오지 않는다 */
const STILL = cards.items.find((c) => c.id === '109701')!;
const MENUS = {
  130: truth130.menus,
  132: truth132.menus,
  143: truth143.menus,
} as unknown as Record<
  number,
  Record<string, TrainingMenuRead & { island: TrainingMenuRead['island'] | null }>
>;

/**
 * [섬 특훈] 단추(턴마다 같다). 캡처를 보고 적었다. 적지 않은 턴은 특훈권이 없거나(어두운 단추) 잠겼거나 섬 합숙이라 단추가 없다.
 * [우정 n명, `!`]
 */
const SPECIAL: Record<string, [friends: number, hint: boolean]> = {
  '130/8': [0, false],
  '130/9': [0, false],
  '130/11': [0, true],
  '130/13': [0, true],
  '130/15': [0, true],
  '130/17': [2, false],
  '130/18': [0, true],
  '130/19': [1, true],
  '130/23': [3, true],
  '130/25': [2, false],
  '132/25': [2, false],
  '132/29': [1, true],
  '132/46': [1, true],
  '132/48': [1, true],
};

/** veiled = 실패율을 못 읽은 것으로 볼 훈련 */
function adviceAt(
  [set, captures, turn, turnsLeft, energy, mood, stats]: Turn,
  veiled: readonly string[] = [],
) {
  const input: AdviceInput = {
    state: replay([]),
    turn: {
      turn,
      turnsLeft,
      stats,
      skillPt: 0,
      mood: parseMood(mood),
      energy,
      goal: GOALS[`tablet/tablet_menu${set}_${captures[0]}.jpg`],
    },
    scenarioId: 'mujinto',
    trainee: STILL.id,
    runnerCardId: STILL.id,
    // CM40 공략의 목표
    targetStats: { speed: 1850, stamina: 1200, power: 1700, guts: 1300, wit: 1300 },
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus: captures.map((c) => {
      const { island, ...read } = MENUS[set]![`tablet_menu${set}_${c}.jpg`]!;
      const special = SPECIAL[`${set}/${turn}`];
      return {
        ...read,
        ...(veiled.includes(c.slice(3)) ? { failRate: null } : {}),
        ...(island ? { island } : {}),
        islandSpecial: special
          ? { state: 'ready' as const, friends: special[0], hint: special[1] }
          : { state: 'none' as const, friends: null, hint: null },
      };
    }),
    races: races.items as unknown as NonNullable<AdviceInput['races']>,
    aptitudes: STILL.aptitudes,
  };
  const name = () => undefined;
  return planViews(trainingAdvice(input), { full: name, short: name });
}

describe('실제 턴의 추천과 대안', () => {
  it('턴마다의 표', () => {
    const table = TURNS.map((t) => {
      const rows = adviceAt(t).filter((a) => a.role);
      return [
        `${t[0]}/${t[2]}턴 체력 ${t[4] ?? '?'}·${t[5]}`,
        ...rows.map(
          (a) =>
            `${a.role === 'pick' ? '추천' : '대안'} ${a.title}: ${a.reason}${a.scope?.includes('눌러 보기') ? ` [${a.scope}]` : ''}`,
        ),
        ...(rows.length ? [] : ['없음']),
      ].join('\n    ');
    });
    expect(`\n${table.join('\n')}\n`).toMatchInlineSnapshot(`
      "
      130/2턴 체력 100·보통
          추천 스피드: 우정 쌓을 서포트 3명, 클래식 6월까지 쌓아 두면 좋아요
      130/4턴 체력 60·보통
          없음
      130/8턴 체력 90·보통
          추천 섬 특훈: 다음 특훈권이 곧 나와요. 그 전에 쓰지 않으면 버려져요
          대안 스태미나: 우정 쌓을 서포트 3명, 눌러 본 훈련 중 모든 면에서 앞서요
      130/9턴 체력 71·보통
          추천 근성: 우정 쌓을 서포트 2명, 클래식 6월까지 쌓아 두면 좋아요 [눌러 본 1개 중 · 스피드도 눌러 보기]
      130/11턴 체력 30·보통
          추천 휴식: 체력 30%, 눌러 본 훈련은 실패율이 38%부터예요
          대안 파워: 우정 쌓을 서포트 2명, 실패 38%, 클래식 6월까지 쌓아 두면 좋아요
      130/13턴 체력 100·보통
          추천 스태미나: 우정 쌓을 서포트 3명, 클래식 6월까지 쌓아 두면 좋아요 [눌러 본 1개 중 · 스피드도 눌러 보기]
      130/15턴 체력 60·보통
          추천 레이스: 코스모스상: 목표까지 팬 3,752명 모자라요. 잔디·마일 적성이 맞아요
      130/17턴 체력 70·보통
          추천 스피드: 우정 훈련 2명, 눌러 본 훈련 중 모든 면에서 앞서요
          대안 레이스: 삿포로 주니어 스테이크스 외 2개: 목표까지 팬 3,752명 모자라요. 잔디·마일 적성이 맞아요
      130/18턴 체력 49·저조
          추천 휴식: 체력 49%, 눌러 본 훈련은 실패율이 6%부터예요
          대안 외출: 의욕이 저조예요. 외출하면 의욕이 오를 수 있어요
      130/19턴 체력 61·저조
          추천 외출: 의욕이 저조예요. 외출하면 의욕이 오를 수 있어요
          대안 스태미나: 우정 훈련, 모자란 스태미나를 가장 많이 채워요
      130/23턴 체력 49·보통
          추천 섬 특훈: 우정 훈련 3명이에요. 섬 특훈은 우정이 많을수록 좋아요
          대안 스피드: 우정 훈련 3명, 실패 2%, 스탯이 평소보다 더 올라요
      130/25턴 체력 95·보통
          추천 스피드: 우정 훈련, 눌러 본 훈련 중 모든 면에서 앞서요
          대안 섬 특훈: 다음 특훈권이 곧 나와요. 그 전에 쓰지 않으면 버려져요
      132/25턴 체력 95·보통
          추천 스피드, 스태미나 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/28턴 체력 80·보통
          추천 파워: 우정 훈련, 눌러 본 훈련 중 모든 면에서 앞서요
          대안 스태미나 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/29턴 체력 60·보통
          추천 스피드 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/30턴 체력 65·보통
          추천 스피드 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/33턴 체력 91·양호
          추천 스피드: 우정 훈련, 스탯이 평소보다 더 올라요
          대안 지능 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/35턴 체력 100·양호
          추천 스피드: 우정 훈련, 눌러 본 훈련 중 모든 면에서 앞서요
          대안 레이스: 야스다 기념 외 3개: 눌러 본 훈련에 우정과 스킬 Pt가 적어요. 팬 15,000명 필요
      132/37턴 체력 82·양호
          없음
      132/46턴 체력 ?·최상
          추천 스피드 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/48턴 체력 ?·최상
          추천 스피드 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/50턴 체력 100·최상
          추천 스피드: 우정 훈련, 눌러 본 훈련 중 모든 면에서 앞서요
          대안 스태미나 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      132/51턴 체력 78·최상
          추천 스피드, 지능 눌러 보기: 무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요
      "
    `);
  });
});

/** APK 143의 합숙 두 턴(D337). 체력은 정답에 없어 모르는 것으로 둔다. 서포트의 얼굴도 정답에 없다 */
describe('결함이 난 턴', () => {
  const all = (turn: number) =>
    ['speed', 'stamina', 'power', 'guts', 'wit'].map((s) => `${turn}_${s}`);
  it.each([
    [
      38,
      6,
      [906, 658, 506, 418, 491],
      ['speed', 'guts', 'wit'],
      {
        읽음: ['pick 지능: 우정 훈련, 모자란 지능을 가장 많이 채워요'],
        '못 읽음': [
          'pick 스피드, 근성, 지능 다시 눌러 보기: 실패율을 못 읽었어요. 다시 눌러 확인해 보세요',
          'alt 파워: 모자란 스탯을 54만큼 채우지만 실패 3%예요',
        ],
      },
    ],
    [
      39,
      5,
      [953, 671, 513, 423, 495],
      ['guts', 'wit'],
      {
        읽음: [
          'pick 지능: 눌러 본 훈련 중 혼자 실패율이 0%예요',
          'alt 스태미나: 우정 훈련이지만 실패 27%예요',
        ],
        '못 읽음': [
          'pick 근성, 지능 다시 눌러 보기: 실패율을 못 읽었어요. 다시 눌러 확인해 보세요',
          'alt 스태미나: 우정 훈련, 실패 27%, 모자란 스태미나를 가장 많이 채워요',
        ],
      },
    ],
  ] as const)(
    '%i턴: 못 읽은 것이 있으면 다시 눌러 보게 한다',
    (turn, left, stats, veiled, want) => {
      const t: Turn = [143, all(turn), turn, left, null, '최상', [...stats]];
      const say = (v: readonly string[]) =>
        adviceAt(t, v)
          .filter((a) => a.role)
          .map((a) => `${a.role} ${a.title}: ${a.reason}`);
      expect({ 읽음: say([]), '못 읽음': say(veiled) }).toEqual(want);
    },
  );
});
