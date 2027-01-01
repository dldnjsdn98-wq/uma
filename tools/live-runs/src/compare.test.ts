/** 지어낸 육성(sample/)으로 두 형식의 읽기와 다섯 가지 결과, 모순 알림을 본다 */
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { compare, isHeldOut, readFolder, type RunResult, type Source } from './compare.ts';
import { loadGameData, type GameData } from './names.ts';
import { readVideo } from './read-video.ts';
import { readRuns } from './read.ts';
import { report } from './report.ts';

let data: GameData;
let sample: Source;
beforeAll(async () => {
  data = await loadGameData();
  sample = await readFolder(fileURLToPath(new URL('../sample/', import.meta.url)));
});
const OPTIONS = { left: 0, held: false, finalAsTarget: false, detail: true };

describe('CSV 여섯 개', () => {
  let results: RunResult[];
  let problems: Awaited<ReturnType<typeof compare>>['problems'];
  beforeAll(async () => {
    ({ results, problems } = await compare(sample, data));
  });

  it('다섯 가지 결과와 견줄 수 없는 까닭', () => {
    const [main, factor] = results;
    expect(main!.turns.map((t) => t.why ?? t.verdict)).toEqual([
      'pick',
      'pick',
      // 무인도의 클래식부터는 체력이 낮으면 외출이 먼저이고 고른 휴식은 대안이다
      'alt',
      // 의욕이 저조라 외출이 먼저이고, 우정 훈련이 없고 스킬 Pt가 적어 대안은 고른 훈련이 아니라 레이스다(B16)
      'differ',
      'pick',
      'differ',
      'differ',
      '목표 레이스 날',
      'none',
    ]);
    expect(factor!.turns.map((t) => t.why ?? t.verdict)).toEqual([
      'differ',
      '양호실이 켜졌는지 적혀 있지 않음',
    ]);
    expect(main!.events.map((e) => e.why ?? e.verdict)).toEqual([
      'pick',
      'differ',
      '이벤트를 찾지 못했거나 여럿이 맞음',
    ]);
  });

  it('나간 레이스를 출주표로 넣으면 그 턴의 추천은 레이스다', () => {
    const [race] = results[1]!.withEntries;
    expect(race!.verdict).toBe('pick');
    expect(race!.plan!.pick).toMatchObject({ kind: 'race', why: 'entry' });
  });

  it('찾지 못한 이름과 다섯 줄이 아닌 훈련을 알린다', () => {
    const texts = results.flatMap((r) => r.problems).map((p) => `${p.run} ${p.where}: ${p.text}`);
    expect(texts).toContainEqual(expect.stringContaining("'[없는 칭호] 없는 서포트'"));
    expect(texts).toContainEqual(expect.stringContaining("'없는 스킬'"));
    expect(texts).toContainEqual(expect.stringContaining('다섯 훈련 한 줄씩이 아님(4줄)'));
    expect(problems).toEqual([]);
  });

  it('턴 순서, 다음 턴의 스탯, 누르지 않은 훈련의 값, 고른 훈련의 모순을 알린다', async () => {
    const change = (file: '턴' | '훈련', from: string, to: string): Source => {
      const text = sample.tables[file]!;
      expect(text).toContain(from);
      return { ...sample, tables: { ...sample.tables, [file]: text.replace(from, to) } };
    };
    const said = async (s: Source) =>
      (await compare(s, data)).results[0]!.problems.map((p) => p.text).join('\n');
    expect(await said(sample)).not.toMatch(/순서|다음 턴의 값|눌러/);
    expect(await said(change('턴', '1:52,70,보통,219', '1:52,70,보통,212'))).toContain(
      '스피드 200+19≠212',
    );
    expect(
      await said(change('턴', '클래식급 3월 후반,3,13:00', '클래식급 1월 후반,3,13:00')),
    ).toMatch(/턴 순서가 맞지 않음/);
    const row = 'R01,주니어급 데뷔 이전,4,스태미나,아니오,';
    expect(await said(change('훈련', `${row},`, `${row}12,`))).toContain(
      '스태미나: 눌러 보지 않았는데',
    );
    expect(await said(change('턴', '훈련,파워,,,확실', '훈련,근성,,,확실'))).toContain(
      '고른 훈련 근성을(를) 눌러 보지 않은',
    );
  });

  it('힌트카드는 여럿일 수 있고, 자료에 없는 번호를 고른 이벤트는 견주지 않는다', async () => {
    const card = '[백 송이 꽃의 소원을 이 가슴에] 사토노 다이아몬드';
    const two = sample.tables.훈련!.replace(
      `예,${card}`,
      `예,${card} / [일본 최고의 무대를] 스페셜 위크`,
    );
    const { runs } = readRuns({ ...sample.tables, 훈련: two }, data.names);
    const wit = runs[1]!.turns[0]!.trainings.find((t) => t.stat === 'wit');
    expect(wit!.hintCards).toEqual(['30179', '30001']);
    const event =
      '육성번호,턴,이벤트,카드,고른번호\nR01,클래식급 2월 전반,칼세도니가 빛난다,[백 송이 꽃의 소원을 이 가슴에] 사토노 다이아몬드,4';
    const wrong = await compare({ ...sample, tables: { ...sample.tables, 이벤트: event } }, data);
    expect(wrong.results[0]!.events[0]!.why).toBe('선택지 수가 자료와 다름');
  });

  it('빈칸은 모름이고 0이 아니다. 새 칸이 없는 옛 파일도 읽는다', () => {
    const old = {
      육성정보: '육성번호,시나리오,목적,육성마\nR9,무인도,모름,스틸 인 러브',
      턴: '육성번호,턴,남은턴,체력,의욕,스피드,스태미나,파워,근성,지능,스킬Pt,행동,대상\nR9,클래식급 1월 전반,,,,100,,0,많음,1,2,휴식,',
    };
    const { runs, problems } = readRuns(old, data.names);
    const [turn] = runs[0]!.turns;
    expect(turn).toMatchObject({ energy: null, stats: [100, null, 0, null, 1], turnsLeft: null });
    expect(turn!.special).toEqual({ state: null, friends: null, hint: null });
    expect(runs[0]!.purpose).toBeNull();
    const texts = problems.map((p) => `${p.where}: ${p.text}`);
    expect(texts).toContainEqual(
      expect.stringMatching(/^턴\.csv: 없는 칸은 모름으로 읽음:.*섬특훈우정/),
    );
    expect(texts).toContainEqual(expect.stringContaining("'많음'"));
    expect(texts).toContain('훈련.csv: 파일이 없음');
  });

  it('꼭 있어야 할 칸이 없으면 그 파일을 읽지 않는다', () => {
    const { runs, problems } = readRuns({ 육성정보: '육성번호,시나리오\nR1,무인도' }, data.names);
    expect(runs).toEqual([]);
    expect(problems[0]!.text).toContain('목적, 육성마');
  });

  it('표에는 사람 이름과 말한 이유를 적지 않는다', () => {
    const text = report(results, problems, OPTIONS);
    expect(text).toContain('무인도, 본육성');
    expect(text).toContain('말한 이유 있음');
    expect(text).not.toContain('지어낸 예');
    expect(text).not.toContain('스킬 Pt를 벌어요');
  });
});

describe('영상 한 편에 하나인 CSV', () => {
  const HEAD =
    '시각,연차·월·전후반,체력(%),컨디션,스피드,스태미나,파워,근성,지능,스킬Pt,훈련별 정보(눌러 본 훈련만),섬 특훈(특훈권 수/우정 수),발전Pt,다음 특훈권까지 남은 양,평가회까지 남은 턴,실제 행동,이벤트 선택지·결과,외출 선택지·결과,건설 계획,확실함,비고';
  const file = (...turns: string[]) =>
    `\uFEFF영상 링크,\n유튜버,C99\n서버,일본\n시나리오,무인도에 어서 오세요 (無人島へようこそ)\n육성 우마무스메,스틸 인 러브 [緋想の誓衣]\n서포트 카드 1,스피드 SSR 4돌\n서포트 카드 2,"친구 SSR Lv45(3돌), 터커 브라인, 대여"\n최종 스탯 (스피드/스태미나/파워/근성/지능),1890/1428/1738/1249/1316\n\n${HEAD}\n${turns.join('\n')}\n전체 턴 수,2`;
  const NO_EVENT = '없음,없음,없음,확실,';
  const TWO =
    '스피드(Lv1): 서포트 1/우정 1/힌트 있음/실패율 3%/상승 스피드+16 파워+1 스킬Pt+7/발전Pt+78 | 지능: 서포트 2/우정 0/힌트 모름/실패율 모름/상승 지능+9(일부 못 읽음)/발전Pt+60';
  const read = (...turns: string[]) => readVideo('kr-1', file(...turns), data.names).run!;

  it('턴, 훈련, 특훈권, 건설 Pt를 앱의 값으로 바꾼다', () => {
    const run = read(
      `1:00,주니어 데뷔 전 (데뷔까지 8턴),62 (65/104),양호,1,2,3,4,모름,6,${TWO},특훈권 있음(장수는 화면에 안 나옴) / 우정 2명 / 섬 특훈 상승 스피드+9,130,70,8턴,스피드,${NO_EVENT}`,
      `2:00,주니어 데뷔전 당일,모름,모름,1,2,3,4,5,6,안 눌러 봄,특훈권 0장 / 우정 해당 없음,모름,계획 달성(화면 표시),이번 턴 뒤 평가회,"레이스: 텐노상 (가을) (GI, 도쿄 잔디 2000m 중거리) 1착",${NO_EVENT}`,
      `3:00,클래식 1월 전반,50,최상,1,2,3,4,5,6,모름,특훈권 모름 / 우정 해당 없음,400,100,11턴,휴식 (체력+50),없음,없음,없음,불확실,`,
    );
    expect(run).toMatchObject({
      person: 'C99',
      server: '일본',
      purpose: 'main',
      trainee: '109701',
    });
    expect(run.scenario!.id).toBe('mujinto');
    expect(run.supports).toEqual([null, '30257', null, null, null, null]);
    expect(run.final).toMatchObject({ speed: 1890, wit: 1316 });
    const [a, b, c] = run.turns;
    expect(a).toMatchObject({
      turn: 4,
      turnsLeft: 8,
      energy: 62,
      mood: 'good',
      stats: [1, 2, 3, 4, null],
      evalTurns: 8,
      special: { state: 'ready', friends: 2 },
      action: '훈련',
      target: '스피드',
    });
    // 130 + 70 = 첫 특훈권의 선. 78은 그 선을 넘고 60은 10이 남는다
    expect(a!.trainings).toMatchObject([
      {
        stat: 'speed',
        gains: [16, 0, 1, 0, 0],
        skillPt: 7,
        failRate: 3,
        friendship: true,
        hint: true,
        build: { gain: 78, left: 0, goal: 'ticket' },
      },
      {
        stat: 'wit',
        gains: [null, null, null, null, 9],
        skillPt: null,
        failRate: null,
        friendship: false,
        hint: null,
        build: { gain: 60, left: 10, goal: 'ticket' },
      },
    ]);
    expect(b).toMatchObject({
      turn: 12,
      turnsLeft: 0,
      energy: null,
      mood: null,
      evalTurns: null,
      special: { state: 'none', friends: null },
      action: '레이스',
      target: '텐노상 (가을)',
    });
    expect(c).toMatchObject({ turn: 25, action: '휴식', unsure: true, trainingsKnown: false });
  });

  it('메인의 남은 양과, 다음 턴이 목표 레이스인 것을 채운다', () => {
    const turn = (label: string, pt: string, left: string, action: string, events = '없음') =>
      `1:00,${label},80,보통,1,2,3,4,5,6,안 눌러 봄,모름,${pt},${left},모름,${action},"${events}",없음,없음,확실,`;
    const race = '레이스: 벚꽃상 (GI) 1착';
    const run = read(
      turn('클래식 3월 전반', '180', '120', '휴식'),
      turn('클래식 3월 후반', '180', '120', '휴식'),
      // 목표 레이스는 62, 다른 레이스는 22 오른다
      turn('클래식 4월 전반', '180', '120', race),
      turn('클래식 4월 후반', '242', '58', race),
      turn('클래식 5월 전반', '264', '계획 달성(화면 표시)', '휴식'),
      turn('클래식 5월 후반', '모름', '모름', race, '[가] 발전Pt+62'),
      turn('시니어 12월 전반', '모름', '모름', '휴식'),
      turn('시니어 12월 후반', '모름', '모름', race),
    );
    expect(run.turns.map((t) => t.turnsLeft)).toEqual([null, 1, null, null, 1, null, 1, null]);
    const { turns } = run;
    expect(turns[0]!.plan).toEqual({ left: 120, goal: 'ticket', done: false });
    expect(turns[4]!.plan).toEqual({ left: null, goal: null, done: true });
    expect(turns[5]!.plan).toBeNull();
  });

  it('이벤트의 체력은 다음 턴의 값에서 뒤의 결과를 빼서 되짚고, 힌트 Lv은 쌓는다', () => {
    const turn = (label: string, energy: string, events: string) =>
      `1:00,${label},${energy},보통,1,2,3,4,5,6,안 눌러 봄,화면에 없음(섬 특훈 열리기 전),모름,모름,모름,휴식,"${events}",없음,없음,확실,`;
    const A = "[가] 선택지: 하나 / 둘 → 고름: 둘 → 결과: 체력-10, 힌트 '직선 회복' Lv+2";
    const B =
      "[나] 선택지: 하나 / 둘 → 고름: 모름 → 결과: 최대체력+4, 체력+5, 힌트 '직선 회복' Lv+1";
    const events = (next: string, text = `${A} || ${B} || [다] 스피드+5`) =>
      read(turn('클래식 1월 전반', '80', text), turn('클래식 1월 후반', next, '없음'));
    const run = events('60');
    expect(run.events).toMatchObject([
      { title: '가', energy: 65, mood: 'normal', picked: 1, choices: ['하나', '둘'] },
      { title: '나', energy: 55, picked: null },
    ]);
    expect(run.skills.map((s) => s.hintLv)).toEqual([2, 3]);
    const both = '[가] 선택지: 하나 / 둘 → 고름: 둘 → 결과: 체력-15, 파워+6, 체력+20';
    expect(events('60', both).events[0]!.energy).toBe(55);
    // 가득 찼으면 넘친 만큼을, 결과를 모르면 바뀐 만큼을 알 수 없다
    expect(events('100').events.map((e) => e.energy)).toEqual([null, null]);
    expect(
      events('60', `${A} || [라] 선택지: 하나 / 둘 → 고름: 둘`).events.map((e) => e.energy),
    ).toEqual([null, null]);
  });

  it('불확실한 턴과 누른 훈련을 모르는 턴은 견주지 않는다', async () => {
    const tail = (sure: string) =>
      `특훈권 없음(실행 가능 표시 없음) / 우정 해당 없음,모름,모름,모름,스피드,없음,없음,없음,${sure},`;
    const turn = (label: string, pressed: string, sure: string) =>
      `1:00,${label},80,보통,1,2,3,4,5,6,${pressed},${tail(sure)}`;
    const text = file(
      turn('클래식 1월 전반', TWO, '불확실'),
      turn('클래식 1월 후반', '모름', '확실'),
      turn('클래식 2월 전반', TWO, '확실'),
      turn('파이널 예선', TWO, '확실'),
    );
    const { results } = await compare({ tables: {}, videos: new Map([['kr-1', text]]) }, data);
    expect(results[0]!.turns.map((t) => t.why ?? t.verdict)).toEqual([
      '읽은 값이 불확실함',
      '눌러 본 훈련을 모름',
      'pick',
      '파이널즈',
    ]);
    const table = report(results, [], OPTIONS);
    expect(table).toMatch(/\| C99 \| 1 \| 1 \|/);
  });

  it('제목 줄이 다르면 읽지 않고 알린다', () => {
    const { run, problems } = readVideo('x', '영상 링크,\n\n시각,턴\n1:00,2', data.names);
    expect(run).toBeNull();
    expect(problems[0]!.text).toContain('연차·월·전후반');
  });
});

it('떼어 두는 육성은 번호로 정한다', () => {
  expect(
    ['R05', 'kr-310-abc', 'jp-101-9k5', 'R12', '번호 없음'].map((id) => isHeldOut({ id })),
  ).toEqual([true, true, false, false, false]);
});
