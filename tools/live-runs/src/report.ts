/** 견준 결과 → 마크다운. 화면 문구가 아니라 규칙을 고치는 사람이 읽는 표라 이유는 규칙의 이름과 값으로 적는다 */
import { STAT_KEYS, type ChoiceAdvice, type StatName } from '@uma/domain/training';
import type { TurnChoice } from '@uma/domain/training-advice';
import { STAT_NAMES } from './format.ts';
import { statOf, VERDICTS, type EventJudged, type TurnJudged, type Verdict } from './judge.ts';
import type { RunResult } from './compare.ts';
import type { Problem, Run, TurnRow } from './run.ts';

const statName = (s: StatName) => STAT_NAMES[STAT_KEYS.indexOf(s)]!;
const known = (v: number | null | undefined, unit = '') => (v == null ? '?' : `${v}${unit}`);
const MOODS = { best: '최상', good: '양호', normal: '보통', bad: '저조', worst: '최악' };

/** 추천이 고른 까닭 */
const WHY: Record<string, string> = {
  energy: '체력이 낮음',
  camp: '합숙 준비',
  mood: '의욕이 낮음',
  low: '의욕이 낮음',
  gimmick: '공략',
  refill: '체력 채우기',
  save: '특훈권 아끼기',
  goal: '목표 팬 수',
  first: '레이스 먼저',
  fans: '팬 수 기준',
  weak: '약한 훈련',
  reread: '실패율을 못 읽음',
  light: '우정과 스킬 Pt가 적음',
  recover: '평가회가 체력을 채움',
  points: '스킬 Pt 모자람',
  entry: '출주표',
  friendship: '우정 훈련',
  expiring: '다음 특훈권이 곧 나옴',
  opens: '우정 훈련이 열리는 서포트가 있음',
  spare: '아껴도 됨',
  hint: '힌트',
};

function trainingFacts({ facts: f, fillsMost, best }: Extract<TurnChoice, { kind: 'training' }>) {
  const list = [
    f.plan != null && `건설 계획(평가회 ${f.plan}턴)`,
    f.friendship && `우정 ${known(f.friends, '명')}`,
    f.bond > 0 && `쌓을 ${f.bond}명`,
    f.hint && `힌트 ${f.hint.names.length}개`,
    fillsMost && (fillsMost === 'skillPt' ? '스킬 Pt 최대' : `목표 채움 ${known(f.fill)}`),
    f.failRate !== 0 && `실패 ${known(f.failRate, '%')}`,
    best && '모든 점에서 앞섬',
  ].filter((x) => typeof x === 'string');
  return list.join(', ') || '이유 약함';
}

export function choiceText(c: TurnChoice | null): string {
  if (!c) return '없음';
  const gimmick = c.gimmick ? `, 공략 ${c.gimmick}` : '';
  switch (c.kind) {
    case 'training':
      return `${statName(c.facts.stat)}: ${trainingFacts(c)}${gimmick}`;
    case 'press':
      return `${c.stats.map(statName).join('·')} 눌러 보기: ${WHY[c.why]}${gimmick}`;
    case 'rest':
      return `휴식: ${WHY[c.why]}${gimmick}`;
    case 'outing':
      return `외출: ${WHY[c.why]}${c.tucker ? `, ${c.tucker === 'book' ? '책' : '사진집'}` : ''}${gimmick}`;
    case 'race':
      return `레이스: ${WHY[c.why]}${gimmick}`;
    case 'infirmary':
      return `양호실: 켜져 있음${gimmick}`;
    case 'special':
      return `섬 특훈: ${c.why === 'camp' ? '합숙이 시작되면 사라짐' : WHY[c.why]}, 우정 ${known(c.friends, '명')}${gimmick}`;
  }
}

function eventText({ advice, row }: EventJudged): string {
  const name = (k: number) => `${k + 1}번${row.choices[k] ? ` ${row.choices[k]}` : ''}`;
  if (!advice) return '없음';
  return `${name(advice.choiceIndex)}: ${reasonText(advice.reason)}`;
}
function reasonText(r: ChoiceAdvice['reason']): string {
  switch (r.kind) {
    case 'guide':
      return `공략 ${r.name}`;
    case 'build':
      return r.gain > 0 ? `발전 Pt ${r.gain}` : '특훈권 지키기';
    case 'hint':
      return `힌트 ${r.names.join('·')}`;
    case 'chain':
      return `뒤 단계의 ${r.names.join('·')}`;
    case 'energy':
      return `체력 ${r.energy}에서 ${r.gain} 회복`;
    case 'mood':
      return `의욕 ${MOODS[r.mood]}`;
    case 'stat':
      return `목표 스탯 ${r.fills.map((f) => `${statName(f.stat)} ${f.gain}`).join('·')}`;
    case 'skillPt':
      return `스킬 Pt ${r.gain}`;
    case 'bond':
      return `${r.names.join('·')}의 우정도 ${r.more}`;
  }
}

/** 그때 읽은 값 */
function readText(t: TurnRow): string {
  const pressed = t.trainings
    .filter((r) => r.pressed)
    .map((r) => {
      const gains = r.gains.map((g) => known(g)).join('/');
      const marks = [
        r.friendship && `우정 ${known(r.friends)}`,
        !!r.bond && `쌓을 ${r.bond}`,
        r.hint && '!',
        r.build.gain != null && `건설 ${r.build.gain}`,
      ].filter((x) => typeof x === 'string');
      return `${statName(r.stat)} ${gains} Pt ${known(r.skillPt)} 실패 ${known(r.failRate, '%')}${marks.length ? ` (${marks.join(', ')})` : ''}`;
    });
  return [
    `체력 ${known(t.energy)}`,
    t.mood ? MOODS[t.mood] : '의욕 ?',
    `스탯 ${t.stats.map((s) => known(s)).join('/')}`,
    ...(t.special.state === 'ready' ? [`특훈권 있음, 우정 ${known(t.special.friends)}`] : []),
    pressed.length ? `눌러 봄: ${pressed.join('; ')}` : '눌러 본 훈련 없음',
  ].join(', ');
}

const cell = (s: string) => s.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ');
const row = (cells: readonly (string | number)[]) =>
  `| ${cells.map((c) => cell(String(c))).join(' | ')} |`;
const tableOf = (head: readonly string[], rows: readonly (readonly (string | number)[])[]) =>
  [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');

const PURPOSE = { main: '본육성', factor: '인자작' };
const percent = (n: number, all: number) => (all ? `${Math.round((n / all) * 100)}%` : '-');
const median = (xs: readonly number[]) =>
  xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : null;
const mean = (xs: readonly number[]) =>
  xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '?';
function groupBy<T>(xs: readonly T[], key: (x: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const x of xs) out.set(key(x), [...(out.get(key(x)) ?? []), x]);
  return [...out];
}

/** 사람을 가르는 부호. 부호가 아닌 이름이 적힌 자료에서도 이름을 내지 않는다 */
function aliases(results: readonly RunResult[]): (run: Run) => string {
  const people = [...new Set(results.flatMap((r) => r.run.person ?? []))].sort();
  return ({ person }) =>
    person == null ? '모름' : /^C\d+$/.test(person) ? person : `P${people.indexOf(person) + 1}`;
}

/** 다섯 가지 결과의 수와, 견준 것 가운데 추천·대안과 같은 비율 */
function counts(list: readonly { verdict: Verdict }[], verdicts: readonly Verdict[]) {
  const n = (v: Verdict) => list.filter((x) => x.verdict === v).length;
  const judged = list.length - n('skip');
  return [
    ...verdicts.map(n),
    list.length,
    percent(n('pick'), judged),
    ...(verdicts.includes('alt') ? [percent(n('pick') + n('alt'), judged)] : []),
  ];
}
const TURN: readonly Verdict[] = ['pick', 'alt', 'differ', 'none', 'skip'];
const EVENT: readonly Verdict[] = ['pick', 'differ', 'none', 'skip'];

function summary(
  results: readonly RunResult[],
  title: string,
  groupOf: (r: Run) => string,
  of: (r: RunResult) => readonly { verdict: Verdict }[],
  verdicts: readonly Verdict[] = TURN,
): string {
  return tableOf(
    [
      title,
      '육성',
      ...verdicts.map((v) => VERDICTS[v]),
      '모두',
      '추천',
      ...(verdicts.includes('alt') ? ['추천·대안'] : []),
    ],
    groupBy(results, (r) => groupOf(r.run))
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([name, list]) => [name, list.length, ...counts(list.flatMap(of), verdicts)]),
  );
}

/** 사람마다 같은 무게로 본 비율: 여러 편을 올린 사람이 결과를 끌고 가지 않는지 견준다 */
function evenly(results: readonly RunResult[], personOf: (r: Run) => string): string {
  const rates = groupBy(results, (r) => personOf(r.run)).flatMap(([, list]) => {
    const judged = list.flatMap((r) => r.turns).filter((t) => t.verdict !== 'skip');
    if (!judged.length) return [];
    const share = (...vs: Verdict[]) =>
      judged.filter((t) => vs.includes(t.verdict)).length / judged.length;
    return [[share('pick'), share('pick', 'alt')] as const];
  });
  const avg = (k: 0 | 1) =>
    percent(
      rates.reduce((sum, r) => sum + r[k], 0),
      rates.length,
    );
  return `사람마다 같은 무게로 보면 추천 ${avg(0)}, 추천·대안 ${avg(1)}(${rates.length}명).`;
}

/** 까닭별 수(많은 순) */
const tally = (whys: readonly (string | null)[]) =>
  groupBy(
    whys.flatMap((w) => w ?? []),
    (w) => w,
  )
    .sort((a, b) => b[1].length - a[1].length)
    .map(([why, xs]) => `- ${why}: ${xs.length}`)
    .join('\n');

/** 앱의 추천을 종류와 까닭으로 묶은 이름 */
function kindText(c: TurnChoice | null): string {
  if (!c) return '추천 없음';
  if (c.kind !== 'training')
    return choiceText(c.kind === 'press' ? { ...c, stats: [] } : c)
      .split(',')[0]!
      .trim();
  const f = c.facts;
  const why =
    f.plan != null
      ? '건설 계획'
      : f.friendship
        ? '우정 훈련'
        : f.bond
          ? '우정 쌓기'
          : f.hint
            ? '힌트'
            : f.fill
              ? '모자란 스탯'
              : f.needPt != null
                ? '스킬 Pt'
                : '그 밖';
  return `훈련: ${why}`;
}

const friendsOf = (t: TurnRow, stat: StatName) =>
  t.trainings.find((r) => r.stat === stat && r.pressed)?.friends ?? null;

/** 유튜버의 행동. 앱도 훈련을 권했으면 우정 수를 견준다 */
function didText({ row: t, plan }: TurnJudged): string {
  if (t.action !== '훈련') return t.action;
  const pick = plan?.pick;
  if (pick?.kind !== 'training') return '훈련';
  const [mine, app] = [friendsOf(t, statOf(t.target)!), friendsOf(t, pick.facts.stat)];
  if (mine == null || app == null) return '다른 훈련';
  return `다른 훈련(우정이 ${mine > app ? '더 많음' : mine < app ? '더 적음' : '같음'})`;
}

const SHOWN = 3;
/** 추천과 다른 턴을 앱의 추천과 유튜버의 행동으로 묶는다 */
function groups(
  results: readonly RunResult[],
  of: (r: RunResult) => readonly TurnJudged[],
  personOf: (r: Run) => string,
): string {
  const all = results.flatMap((r) =>
    of(r)
      .filter((t) => t.verdict === 'differ' || t.verdict === 'none' || t.verdict === 'alt')
      .map((t) => ({ run: r.run, person: personOf(r.run), t })),
  );
  const rows = groupBy(all, ({ t }) => `${kindText(t.plan!.pick)}|${didText(t)}`)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([key, list]) => {
      const people = groupBy(list, (x) => x.person);
      const turns = list.map((x) => x.t.row);
      const friends = turns.flatMap((t) => {
        const known = t.trainings.flatMap((r) => (r.pressed ? (r.friends ?? []) : []));
        return known.length ? [Math.max(...known)] : [];
      });
      const ready = turns.filter((t) => t.special.state === 'ready');
      // 대표 턴은 사람을 바꿔 가며 고른다
      const examples = people.slice(0, SHOWN).map(([, [x]]) => `${x!.run.id} ${x!.t.row.label}`);
      const [app, did] = key.split('|');
      return [
        app!,
        did!,
        list.length,
        list.filter((x) => x.t.verdict === 'alt').length,
        people.length,
        median(turns.flatMap((t) => t.energy ?? [])) ?? '?',
        mean(friends),
        percent(ready.length, turns.length),
        mean(ready.flatMap((t) => t.special.friends ?? [])),
        examples.join(', '),
      ];
    });
  return rows.length
    ? tableOf(
        [
          '앱의 추천',
          '유튜버',
          '턴',
          '그중 대안과 같음',
          '사람',
          '체력(중앙값)',
          '눌러 본 훈련의 가장 많은 우정(평균)',
          '특훈권 있음',
          '섬 특훈 우정(평균)',
          '대표 턴',
        ],
        rows,
      )
    : '';
}

/** 문제를 종류로 묶는다: 따옴표 안의 이름과 숫자만 다른 것은 하나로 센다 */
function problemKinds(problems: readonly Problem[]): string {
  const kind = (p: Problem) =>
    `${p.text.replace(/'[^']*'/g, '…').replace(/(?:: |\()[^:]*\d.*$/, '')}`.replace(/\d+/g, 'n');
  return groupBy(problems, kind)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([, [first, ...more]]) => {
      const at = `${first!.run ? `${first!.run} ` : ''}${first!.where}: ${first!.text}`;
      return `- ${at}${more.length ? ` (같은 종류 ${more.length}개 더)` : ''}`;
    })
    .join('\n');
}
const problemText = (p: Problem) => `- ${p.run ? `${p.run} ` : ''}${p.where}: ${p.text}`;

export interface ReportOptions {
  /** 여기에 넣지 않은 육성의 수 */
  left: number;
  /** 떼어 둔 육성만 본 표 */
  held: boolean;
  finalAsTarget: boolean;
  /** 턴마다 한 줄씩 낸다 */
  detail: boolean;
}

export function report(
  results: readonly RunResult[],
  general: readonly Problem[],
  { left, held, finalAsTarget, detail }: ReportOptions,
): string {
  const turns = results.flatMap((r) => r.turns);
  const events = results.flatMap((r) => r.events);
  const problems = [...general, ...results.flatMap((r) => r.problems)];
  const personOf = aliases(results);
  const section = (title: string, ...body: string[]) =>
    `## ${title}\n\n${body.filter(Boolean).join('\n\n') || '없음'}`;
  const where = (run: Run, t: { label: string; timeText: string }) =>
    `${run.id} ${t.label}${t.timeText ? ` ${t.timeText}` : ''}`;
  const said = (yes: boolean) => (yes ? ', 말한 이유 있음' : '');
  const scenarioOf = ({ scenario, purpose }: Run) =>
    `${scenario?.name ?? '시나리오 모름'}, ${purpose ? PURPOSE[purpose] : '목적 모름'}`;
  const serverOf = (r: Run) => r.server ?? '모름';
  const main = results.filter((r) => r.run.purpose !== 'factor');
  const without = (of: (r: Run) => boolean) => main.filter((r) => of(r.run)).length;
  const noSkills = without((r) => !r.coreSkills.length);
  const noTargets = without((r) => !r.targets);
  const lines = (of: (r: RunResult) => string[]) => results.flatMap(of).join('\n');
  return [
    '# 육성 실황과 추천 견주기',
    [
      `육성 ${results.length}개, 사람 ${new Set(results.map((r) => personOf(r.run))).size}명, 턴 ${turns.length}개, 선택지 ${events.length}개.`,
      '유튜버와 같은 비율은 정답률이 아니다. 앱 화면과 문구에 쓰지 않는다.',
      held ? '떼어 둔 육성만 본 표다.' : left ? `떼어 둔 육성 ${left}개는 넣지 않았다.` : '',
      noSkills
        ? `핵심 스킬을 모르는 본육성 ${noSkills}개: 힌트와 스킬 Pt를 이유로 하는 추천이 쉰다.`
        : '',
      finalAsTarget
        ? '끝났을 때의 스탯을 목표로 보았다. 유튜버가 처음부터 정한 목표가 아니라 결과를 알고 넣은 값이다.'
        : '',
      noTargets
        ? `목표 스탯을 모르는 본육성 ${noTargets}개: 모자란 스탯을 이유로 하는 추천이 쉰다.`
        : '',
    ]
      .filter(Boolean)
      .map((s) => `- ${s}`)
      .join('\n'),
    section(
      `자료의 문제 ${problems.length}개`,
      detail ? problems.map(problemText).join('\n') : problemKinds(problems),
    ),
    section(
      '턴',
      summary(results, '시나리오, 목적', scenarioOf, (r) => r.turns),
      summary(results, '서버', serverOf, (r) => r.turns),
      summary(results, '사람', personOf, (r) => r.turns),
      evenly(results, personOf),
    ),
    section(
      '나간 레이스를 출주표로 넣고 견준 턴',
      '자료에 출주표가 없어, 실제로 나간 레이스를 미리 정한 것으로 넣었다. 레이스에 나간 턴은 늘 추천과 같다.',
      summary(results, '시나리오, 목적', scenarioOf, (r) => r.withEntries),
      summary(results, '서버', serverOf, (r) => r.withEntries),
    ),
    section('턴을 견줄 수 없는 까닭', tally(turns.map((t) => t.why))),
    section(
      '추천과 다른 턴의 묶음',
      groups(results, (r) => r.turns, personOf),
    ),
    ...(detail
      ? [
          section(
            '추천과 다른 턴',
            lines(({ run, turns }) =>
              turns
                .filter((t) => t.verdict === 'differ' || t.verdict === 'none')
                .map(({ row: t, plan }) =>
                  [
                    `- **${where(run, t)}**${t.unsure ? ' (애매하게 읽음)' : ''}: ${readText(t)}`,
                    `추천 ${choiceText(plan!.pick)}`,
                    `대안 ${choiceText(plan!.alt)}`,
                    `유튜버 ${t.action}${t.target ? ` ${t.target}` : ''}${said(t.hasReason)}`,
                  ].join(' → '),
                ),
            ),
          ),
        ]
      : []),
    section(
      '이벤트 선택지',
      summary(results, '시나리오, 목적', scenarioOf, (r) => r.events, EVENT),
      summary(results, '서버', serverOf, (r) => r.events, EVENT),
    ),
    section('선택지를 견줄 수 없는 까닭', tally(events.map((e) => e.why))),
    section(
      '추천과 다른 선택지',
      tally(events.flatMap((e) => (e.verdict === 'differ' ? [e.advice!.reason.kind] : []))),
      detail
        ? lines(({ run, events }) =>
            events
              .filter((e) => e.verdict === 'differ')
              .map((e) => {
                const did = e.row.choices[e.row.picked!];
                return `- **${where(run, e.row)}** ${e.row.title}: 추천 ${eventText(e)} → 유튜버 ${e.row.picked! + 1}번${did ? ` ${did}` : ''}`;
              }),
          )
        : '',
    ),
  ].join('\n\n');
}
