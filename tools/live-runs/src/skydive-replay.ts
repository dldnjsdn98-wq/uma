/**
 * 오프라인 리플레이 검증(B18). 이미 적어 둔 기록만 읽어 추천 규칙의 일관성, 결측, 이상한 턴을 요약한다. 순수 함수이고 게임이나
 * 앱에는 아무것도 보내지 않는다.
 * - CSV(`data/`, `sample/`): `compare`가 다시 돌린 추천을 본다
 * - JSON: 앱에서 복사한 UMA ASSIST JSON 하나나 여러 개의 배열. 추천은 복사한 때의 턴에만 있다
 * 기록에는 PC의 경로나 사람이 적은 글이 섞여 있을 수 있다. 보고서와 오류에는 숫자, 정해 둔 이름, 짧은 육성번호만 적는다
 */
import { MOODS, STAT_KEYS } from '@uma/domain/training';
import type { TurnChoice, TurnPlan } from '@uma/domain/training-advice';
import type { RunResult } from './compare.ts';
import { STAT_NAMES } from './format.ts';

export interface ReplayAction {
  /** `training:speed`처럼 행동과 스탯 */
  name: string;
  race: boolean;
  /** 실패율이 그 훈련의 상한을 넘음. 계획을 채울 마지막 기회라 일부러 권한 것은 아니다. JSON에는 실패율이 없어 늘 false */
  overFail: boolean;
}
export interface ReplayPlan {
  pick: ReplayAction | null;
  alt: ReplayAction | null;
  /** 이 턴에 출주표의 레이스가 있는 것으로 보고 낸 추천 */
  entry: boolean;
}
export interface ReplayTurn {
  turn: number | null;
  turnsLeft: number | null;
  energy: number | null;
  mood: string | null;
  /** 스피드, 스태미나, 파워, 근성, 지능 */
  stats: readonly (number | null)[];
  skillPt: number | null;
  /** 이 턴에 낸 추천. 돌리지 않았으면 빈 목록 */
  plans: readonly ReplayPlan[];
}
export interface ReplayRun {
  id: string;
  turns: readonly ReplayTurn[];
}

export interface ReplayIssue {
  run: string;
  where: string;
  text: string;
}
const FIELDS = {
  turn: '턴',
  turnsLeft: '남은 턴',
  energy: '체력',
  mood: '의욕',
  stats: '스탯(하나라도)',
  skillPt: '스킬 Pt',
} as const;
type Field = keyof typeof FIELDS;
const FIELD_KEYS = Object.keys(FIELDS) as Field[];

export interface ReplaySummary {
  runs: number;
  turns: number;
  /** 추천을 본 턴 */
  planned: number;
  rules: ReplayIssue[];
  /** 칸마다 모르는 턴의 수 */
  missing: Record<Field, number>;
  /** 앞뒤 줄 사이에 기록이 없는 턴의 수 */
  skipped: number;
  odd: ReplayIssue[];
}

/** 파이널즈까지 넉넉히 */
const LAST_TURN = 78;
/** 한 턴에 이 비율 아래로 줄거나, 두 배를 넘으면서 이만큼 넘게 오르면 잘못 읽은 값일 수 있다. 앱이 의심하는 기준과 같다 */
const DROP_MIN = 0.6;
const JUMP_MIN = 150;

/** 추천 하나가 지켜야 할 것 가운데 어긋난 것 */
function brokenRules(t: ReplayTurn, { pick, alt, entry }: ReplayPlan): string[] {
  const out: string[] = [];
  if (alt && !pick) out.push(`추천이 없는데 대안이 있음(${alt.name})`);
  if (alt && alt.name === pick?.name) out.push(`대안이 추천과 같음(${alt.name})`);
  if (pick && t.turnsLeft === 0) out.push(`목표 레이스의 날인데 추천이 있음(${pick.name})`);
  if (entry && !pick?.race)
    out.push(`출주표에 레이스가 있는데 추천이 레이스가 아님(${pick?.name ?? '없음'})`);
  for (const a of [pick, alt])
    if (a?.overFail) out.push(`실패율이 상한을 넘는 훈련을 권함(${a.name})`);
  return out;
}

/** 혼자 봐도 이상한 값 */
function oddValues({ turn, turnsLeft, energy, stats, skillPt }: ReplayTurn): string[] {
  const minus = [...STAT_NAMES, '스킬 Pt'].flatMap((name, k) => {
    const v = [...stats, skillPt][k];
    return v != null && v < 0 ? [`${name}가 음수임(${v})`] : [];
  });
  return [
    ...(turn != null && (turn < 1 || turn > LAST_TURN) ? ['없는 턴임'] : []),
    ...(turnsLeft != null && turnsLeft < 0 ? [`남은 턴이 음수임(${turnsLeft})`] : []),
    ...(energy != null && (energy < 0 || energy > 100) ? [`체력이 0~100이 아님(${energy})`] : []),
    ...minus,
  ];
}

/** 바로 앞 턴과 견줘 크게 달라진 스탯 */
const jumps = (before: ReplayTurn, now: ReplayTurn): string[] =>
  STAT_NAMES.flatMap((name, k) => {
    const [a, b] = [before.stats[k], now.stats[k]];
    if (a == null || b == null || b < 0) return [];
    return b < a * DROP_MIN || (b > a * 2 && b - a > JUMP_MIN) ? [`${name}가 ${a} → ${b}`] : [];
  });

/** 그대로 적어도 되는 육성번호(`R01`, `jp-101-…`, JSON의 `기록 1`). 아니면 차례로 적는다: 글자만 바꾸면 경로의 낱말이 남는다 */
const SAFE_ID = /^(?:기록 \d+|[A-Za-z0-9_-]{1,40})$/;
const safeId = (id: string, k: number) => (SAFE_ID.test(id) ? id : `기록 ${k + 1}`);

export function replaySummary(runs: readonly ReplayRun[]): ReplaySummary {
  const all = runs.flatMap((r) => r.turns);
  const count = (of: (t: ReplayTurn) => boolean) => all.filter(of).length;
  const empty = (f: Field) => (t: ReplayTurn) =>
    f === 'stats' ? t.stats.some((v) => v == null) : t[f] == null;
  const rules: ReplayIssue[] = [];
  const odd: ReplayIssue[] = [];
  let skipped = 0;
  for (const [n, { id, turns }] of runs.entries()) {
    const run = safeId(id, n);
    let last: ReplayTurn | null = null;
    turns.forEach((t, k) => {
      const where = t.turn == null ? `${k + 1}번째 줄` : `${t.turn}턴`;
      const issue = (text: string) => ({ run, where, text });
      // 출주표가 있을 때와 없을 때의 추천이 같은 것을 어기면 한 번만 적는다
      rules.push(...[...new Set(t.plans.flatMap((p) => brokenRules(t, p)))].map(issue));
      odd.push(...oddValues(t).map(issue));
      if (t.turn == null) return;
      const gap = last ? t.turn - last.turn! : 1;
      if (gap <= 0) odd.push(issue(`앞줄(${last!.turn}턴)보다 뒤가 아님`));
      else skipped += gap - 1;
      if (last && gap === 1) odd.push(...jumps(last, t).map(issue));
      last = t;
    });
  }
  return {
    runs: runs.length,
    turns: all.length,
    planned: count((t) => t.plans.length > 0),
    rules,
    missing: Object.fromEntries(FIELD_KEYS.map((f) => [f, count(empty(f))])) as Record<
      Field,
      number
    >,
    skipped,
    odd,
  };
}

function actionOf(c: TurnChoice | null): ReplayAction | null {
  if (!c) return null;
  const stat = c.kind === 'training' ? c.facts.stat : c.kind === 'press' ? c.stats.join('+') : '';
  return {
    name: c.kind + (stat && `:${stat}`),
    race: c.kind === 'race',
    overFail:
      c.kind === 'training' && c.facts.plan == null && (c.facts.failRate ?? 0) > c.facts.safeFail,
  };
}
const planOf = (p: TurnPlan | null, entry: boolean): ReplayPlan[] =>
  p ? [{ pick: actionOf(p.pick), alt: actionOf(p.alt), entry }] : [];

/** `compare`의 결과. 실제로 나간 레이스를 출주표에 넣고 낸 추천도 함께 본다 */
export const fromResults = (results: readonly RunResult[]): ReplayRun[] =>
  results.map(({ run, turns, withEntries }) => ({
    id: run.id,
    turns: run.turns.map(
      ({ turn, turnsLeft, energy, mood, stats, skillPt, action }, k): ReplayTurn => ({
        turn,
        turnsLeft,
        energy,
        mood,
        stats,
        skillPt,
        plans: [
          ...planOf(turns[k]!.plan, false),
          ...planOf(withEntries[k]!.plan, action === '레이스'),
        ],
      }),
    ),
  }));

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 글을 그대로 보여 줘도 되는 오류. 기록에서 읽은 값은 넣지 않는다 */
class ReplayError extends Error {}

/** CLI가 적을 오류. 다른 오류의 글에는 PC의 경로가 들어 있을 수 있어 코드만 적는다 */
export function errorText(e: unknown): string {
  if (e instanceof ReplayError) return e.message;
  const code = isObject(e) ? e['code'] : null;
  return typeof code === 'string' && /^E[A-Z]{2,15}$/.test(code)
    ? `읽지 못함(${code})`
    : '돌리지 못함';
}

const PLAIN_KINDS: readonly unknown[] = ['rest', 'outing', 'infirmary', 'special', 'race'];
const isStat = (v: unknown) => (STAT_KEYS as readonly unknown[]).includes(v);

/** 행동의 이름. 앱이 적는 행동이 아니면 null */
function actionName({ kind, stat, stats }: Json): string | null {
  if (kind === 'training') return isStat(stat) ? `training:${String(stat)}` : null;
  if (kind === 'press')
    return Array.isArray(stats) && stats.length && stats.every(isStat)
      ? `press:${stats.join('+')}`
      : null;
  return PLAIN_KINDS.includes(kind) ? String(kind) : null;
}

function assistAction(v: unknown, id: string): ReplayAction | null {
  if (v == null) return null;
  const name = isObject(v) ? actionName(v) : null;
  // 추천이 없는 것으로 보면 엉뚱한 어긋남을 알리게 된다
  if (!name) throw new ReplayError(`${id}: 모르는 행동이 있음`);
  return { name, race: name === 'race', overFail: false };
}

/** 추천이나 대안이 출주표의 레이스면 그 턴의 출주표에 레이스가 있다 */
const isEntry = (v: unknown) =>
  isObject(v) && v['kind'] === 'race' && (v['entry'] === true || v['raceId'] != null);

function assistPlan(advice: unknown, id: string): ReplayPlan[] {
  if (!isObject(advice)) return [];
  const { pick, alt } = advice;
  return [
    {
      pick: assistAction(pick, id),
      alt: assistAction(alt, id),
      entry: isEntry(pick) || isEntry(alt),
    },
  ];
}

function assistRun(v: unknown, id: string): ReplayRun {
  if (!isObject(v) || v['format'] !== 'uma-assist' || !Array.isArray(v['turns']))
    throw new ReplayError(`${id}: UMA ASSIST JSON이 아님`);
  if (v['version'] !== 1) throw new ReplayError(`${id}: 지원하지 않는 버전임`);
  const turns: unknown[] = v['turns'];
  if (!turns.length) throw new ReplayError(`${id}: 턴이 없음`);
  const plans = assistPlan(v['advice'], id);
  return {
    id,
    turns: turns.map((raw, k, all): ReplayTurn => {
      const t = isObject(raw) ? raw : {};
      const stats = Array.isArray(t['stats']) ? (t['stats'] as unknown[]) : [];
      return {
        turn: num(t['turn']),
        turnsLeft: num(t['turnsLeft']),
        energy: num(t['energy']),
        mood: MOODS.find((x) => x === t['mood']) ?? null,
        stats: STAT_NAMES.map((_, s) => num(stats[s])),
        skillPt: num(t['skillPt']),
        plans: k === all.length - 1 ? plans : [],
      };
    }),
  };
}

/** 앱에서 복사한 JSON 하나나 여러 개의 배열. 읽을 수 없으면 까닭과 함께 던진다 */
export function readAssistRuns(text: string): ReplayRun[] {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new ReplayError('JSON이 아님');
  }
  const list: unknown[] = Array.isArray(json) ? json : [json];
  if (!list.length) throw new ReplayError('기록이 없음');
  return list.map((v, k) => assistRun(v, `기록 ${k + 1}`));
}

/** 마크다운 */
export function replayReport(s: ReplaySummary): string {
  const issues = (title: string, list: readonly ReplayIssue[]) => [
    `${title}: ${list.length ? `${list.length}건` : '없음'}`,
    ...list.map((x) => `- ${x.run} ${x.where}: ${x.text}`),
  ];
  const rate = (n: number) => (s.turns ? `${((n / s.turns) * 100).toFixed(1)}%` : '—');
  return [
    '# 오프라인 리플레이 검증',
    '',
    `육성 ${s.runs}개, 턴 ${s.turns}개, 추천을 본 턴 ${s.planned}개`,
    '',
    '## 규칙의 일관성',
    '',
    ...issues('어긋난 추천', s.rules),
    '',
    '## 결측',
    '',
    '| 칸 | 모르는 턴 | 비율 |',
    '| --- | ---: | ---: |',
    ...FIELD_KEYS.map((f) => `| ${FIELDS[f]} | ${s.missing[f]} | ${rate(s.missing[f])} |`),
    '',
    `기록이 없는 턴: ${s.skipped}개`,
    '',
    '## 이상한 턴',
    '',
    ...issues('이상한 값', s.odd),
  ].join('\n');
}
