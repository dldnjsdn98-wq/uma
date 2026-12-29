/**
 * 영상 한 편에 CSV 하나인 기록(data/) → 육성 하나. 위에 `이름,값` 줄들, 빈 줄, 제목 줄, 턴 줄이 온다.
 * '모름'과 '화면에 없음'은 null이고 0으로 바꾸지 않는다
 */
import { parseTrainingDate, parseMood, STAT_KEYS } from '@uma/domain/training';
import { parseCsv } from './csv.ts';
import { STAT_NAMES } from './format.ts';
import type { Names } from './names.ts';
import type { EventRow, Problem, Run, SkillRow, TrainingRow, TurnRow } from './run.ts';

const COLUMNS = [
  '시각',
  '연차·월·전후반',
  '체력(%)',
  '컨디션',
  ...STAT_NAMES,
  '스킬Pt',
  '훈련별 정보(눌러 본 훈련만)',
  '섬 특훈(특훈권 수/우정 수)',
  '발전Pt',
  '다음 특훈권까지 남은 양',
  '평가회까지 남은 턴',
  '실제 행동',
  '이벤트 선택지·결과',
  '외출 선택지·결과',
  '확실함',
];
/** 시니어 12월 후반 */
const LAST_YEAR_TURN = 72;
/** 이 형식인지 */
export const isVideoFile = (text: string) => parseCsv(text)[0]?.[0]?.trim() === '영상 링크';

type Row = Record<string, string>;
/** 맨 앞의 정수. 숫자로 시작하지 않으면(모름, 화면에 없음) null */
const int = (raw: string): number | null => (/^\d+/.test(raw) ? parseInt(raw, 10) : null);
const pick = (raw: string, re: RegExp): number | null => {
  const m = re.exec(raw);
  return m ? Number(m[1]) : null;
};

/**
 * 건설 게이지의 두 선(첫 특훈권, 계획 완성). 계획마다 정해져 있다: data/의 58편에서 `발전Pt + 남은 양`은 잘못 읽은 여섯 턴을
 * 빼고 늘 이 두 값 가운데 하나다. 계획은 평가회(12·24·36·48·60턴)마다 바뀐다
 */
const LINES: readonly (readonly [until: number, ticket: number, plan: number])[] = [
  [12, 200, 400],
  [24, 200, 500],
  [36, 300, 600],
  [48, 300, 600],
  [60, 400, 800],
];
/** 이 양이 어느 선까지인지. 두 선이 아니면 모른다 */
function lineAt(turn: number | null, total: number): 'ticket' | 'plan' | null {
  const [, ticket, plan] = LINES.find(([until]) => turn != null && turn <= until) ?? [];
  return total === ticket ? 'ticket' : total === plan ? 'plan' : null;
}

/** 훈련 하나: `스피드(Lv1): 서포트 1/우정 0/힌트 없음/실패율 0%/상승 스피드+16 스킬Pt+7/발전Pt+78` */
function trainingOf(raw: string): TrainingRow | null {
  const m = /^(\S+?)(?:\(Lv.*?\))?:\s*(.*)$/.exec(raw);
  const k = m ? STAT_NAMES.indexOf(m[1]!) : -1;
  if (!m || k < 0) return null;
  const parts = m[2]!.split('/');
  const part = (name: string) =>
    parts
      .find((p) => p.startsWith(name))
      ?.slice(name.length)
      .trim() ?? '';
  const up = part('상승');
  // 적힌 것이 없는 스탯은 0이다. 일부를 못 읽었으면 없는 것도 모른다
  const rest = !up || up.includes('모름') || up.includes('못 읽음') ? null : 0;
  const gain = (name: string) => pick(up, new RegExp(`${name}\\+(\\d+)`)) ?? rest;
  const friends = int(part('우정'));
  const hint = part('힌트');
  return {
    stat: STAT_KEYS[k]!,
    pressed: true,
    gains: STAT_NAMES.map(gain),
    skillPt: gain('스킬Pt'),
    failRate: int(part('실패율')),
    friendship: friends == null ? null : friends > 0,
    friends,
    bond: null,
    hint: hint === '있음' ? true : hint === '없음' ? false : null,
    hintCards: [],
    build: { gain: pick(m[2]!, /발전Pt\+(\d+)/), left: null, goal: null },
  };
}

function specialOf(raw: string): TurnRow['special'] {
  const count = pick(raw, /특훈권 (\d+)장/);
  const state = raw.startsWith('화면에 없음')
    ? raw.includes('열리기 전')
      ? 'locked'
      : null
    : raw.startsWith('특훈권 없음') || count === 0
      ? 'none'
      : raw.startsWith('특훈권 있음') || count
        ? 'ready'
        : null;
  return {
    state,
    friends: raw.includes('우정 표시 없음') ? 0 : pick(raw, /우정 (\d+)명/),
    hint: null,
  };
}

/** 훈련을 고르기 전에 메인에서 읽는 남은 양 */
function planOf(turn: number | null, built: string, left: string): TurnRow['plan'] {
  if (left.startsWith('계획 달성')) return { left: null, goal: null, done: true };
  const [now, rest] = [int(built), int(left)];
  const goal = now == null || rest == null ? null : lineAt(turn, now + rest);
  return goal && { left: rest, goal, done: false };
}

/** 앱의 '이 훈련을 하면 앞으로 n pt'. 기록에는 훈련을 고르기 전의 남은 양만 있어 훈련의 상승량을 뺀다 */
function build(t: TurnRow, built: string, left: string): void {
  if (left.startsWith('계획 달성')) {
    for (const r of t.trainings) r.build.goal = 'done';
    return;
  }
  const now = int(built);
  // 고른 훈련을 한 뒤의 양만 보인 줄이 있다. 눌러 본 훈련이 하나면 그것의 값이다
  const after = pick(left, /훈련하면 (\d+)/);
  for (const r of t.trainings) {
    const { gain } = r.build;
    const before =
      int(left) ??
      (after != null && gain != null && t.trainings.length === 1 ? after + gain : null);
    if (before == null) continue;
    r.build.left = gain == null ? null : Math.max(0, before - gain);
    r.build.goal = now == null ? null : lineAt(t.turn, now + before);
  }
}

function actionOf(raw: string): Pick<TurnRow, 'action' | 'target'> {
  const stat = STAT_NAMES.find((n) => raw.startsWith(n));
  if (stat) return { action: '훈련', target: stat };
  const race = /^레이스:\s*(.*)\s\(/.exec(raw);
  if (race) return { action: '레이스', target: race[1]! };
  if (raw.startsWith('섬 특훈')) return { action: '섬특훈', target: '' };
  if (raw.startsWith('양호실')) return { action: '보건실', target: '' };
  const [first = ''] = raw.split(/[\s(]/);
  return { action: raw === '모름' ? '' : first, target: '' };
}

/** 이벤트 하나의 결과. 고른 것이나 결과를 모르면 energy가 null */
interface Effect {
  energy: number | null;
  mood: boolean;
  /** 선택지가 있는 이벤트면 그 줄 */
  row: EventRow | null;
}

/** 한 칸에 ` || `로 이어진 이벤트: `[제목] 선택지: 가 / 나 → 고름: 가 → 결과: …` */
function eventsOf(raw: string, at: Pick<TurnRow, 'label' | 'turn'>) {
  const parts = ['없음', '모름', ''].includes(raw) ? [] : raw.split(' || ');
  const effects = parts.map((part): Effect => {
    const [, title, listed, chosen, result] =
      /^\[(.*)\] 선택지: (.*?)(?: → 고름: (.*?))?(?: → 결과: (.*))?$/.exec(part) ?? [];
    const got = listed === undefined ? part : result;
    // 결과 하나에 체력이 두 번 바뀌기도 한다. 최대 체력은 세지 않는다
    const changes = [...(got ?? '').matchAll(/(?<!최대\s?)체력([+-]\d+)/g)].map((x) =>
      Number(x[1]),
    );
    const effect = {
      energy:
        !got || got.includes('모름') || got.includes('못 읽')
          ? null
          : changes.reduce((a, b) => a + b, 0),
      mood: !!got && /컨디션|의욕/.test(got),
    };
    if (listed === undefined) return { ...effect, row: null };
    const choices = listed.split(' / ').map((s) => s.trim());
    const picked = choices.indexOf(chosen?.trim() ?? '');
    return {
      ...effect,
      row: {
        ...at,
        time: null,
        timeText: '',
        // `제목(제목 일부 불확실)`
        title: title!.replace(/\([^)]*불확실\)$/, ''),
        card: null,
        energy: null,
        mood: null,
        choices,
        picked: picked < 0 ? null : picked,
      },
    };
  });
  const hints = [...raw.matchAll(/힌트 '([^']+)'(?: Lv\+(\d))?/g)].map((h) => ({
    name: h[1]!,
    up: Number(h[2] ?? 1),
  }));
  return { effects, hints };
}

/**
 * 선택지가 떴을 때의 체력과 의욕은 자료에 없다. 이벤트는 행동 뒤에 이어지므로 다음 턴의 값에서 뒤의 결과를 빼서 되짚는다.
 * 다음 턴이 가득 찼으면 넘친 만큼을 알 수 없고, 사이의 결과를 하나라도 모르면 모른다
 */
function traceBack(effects: readonly Effect[], next: TurnRow | undefined): void {
  let energy = next?.energy != null && next.energy < 100 ? next.energy : null;
  let mood = next?.mood ?? null;
  for (const e of [...effects].reverse()) {
    energy = energy == null || e.energy == null ? null : energy - e.energy;
    // 범위를 벗어나면 중간에 가득 찼거나 바닥난 것이다
    if (energy != null && (energy < 0 || energy > 100)) energy = null;
    if (e.mood) mood = null;
    if (e.row) Object.assign(e.row, { energy, mood });
  }
}

/** 그 턴의 발전 Pt. said = 이벤트 칸에 적힌 상승량(없으면 다음 턴과의 차이로 안다) */
interface Built {
  pt: number | null;
  said: number | null;
}
/** 목표 레이스로 오르는 발전 Pt. 다른 레이스는 21~23이다 */
const GOAL_RACE_PT = [60, 64] as const;

/**
 * 자료에는 데뷔 뒤의 '목표까지 남은 턴'이 없다. 다음 턴에 목표 레이스를 뛰었으면 앱은 이 턴에 1을 읽었을 것이라 채운다. 시니어 12월
 * 후반에는 발전 Pt가 없어 목표인지 모르므로 레이스를 뛰었으면 그렇게 본다. 레이스 날은 그대로 둔다
 */
function beforeGoal(turns: readonly TurnRow[], built: readonly Built[]): void {
  turns.forEach((t, k) => {
    const next = turns[k + 1];
    if (t.turn == null || t.turnsLeft != null || next?.turn !== t.turn + 1) return;
    if (next.action !== '레이스') return;
    const [race, after] = [built[k + 1], built[k + 2]];
    const ups = [race?.said, race?.pt == null || after?.pt == null ? null : after.pt - race.pt];
    const goal = ups.some((up) => up != null && up >= GOAL_RACE_PT[0] && up <= GOAL_RACE_PT[1]);
    if (!goal && next.turn !== LAST_YEAR_TURN) return;
    t.turnsLeft = 1;
    // 앱은 목표 글자가 레이스를 가리킬 때만 목표 레이스로 본다. 어느 레이스인지는 쓰지 않는다
    t.goal ??= { text: '목표에서 1착', status: null, fansLeft: null };
  });
}

const finalOf = (raw: string): Run['final'] => {
  const values = raw.split('/').map((v) => int(v.trim()));
  return values.length === 5
    ? (Object.fromEntries(STAT_KEYS.map((k, i) => [k, values[i]!])) as Run['final'])
    : null;
};

export function readVideo(
  id: string,
  text: string,
  names: Names,
): { run: Run | null; problems: Problem[] } {
  const problems: Problem[] = [];
  const say = (where: string, t: string) => problems.push({ run: id, where, text: t });
  const rows = parseCsv(text);
  const top = rows.findIndex((r) => r[0]?.trim() === '시각');
  const cols = (rows[top] ?? []).map((c) => c.trim());
  const lost = COLUMNS.filter((c) => !cols.includes(c));
  if (top < 0 || lost.length) {
    say('제목 줄', `없는 칸이 있어 읽지 않음: ${lost.join(', ')}`);
    return { run: null, problems };
  }
  const info = new Map(rows.slice(0, top).map(([k = '', v = '']) => [k.trim(), v.trim()]));
  const find = <T>(col: string, get: (raw: string) => T | null): T | null => {
    const raw = info.get(col);
    const found = raw ? get(raw) : null;
    if (raw && !found) say(col, `'${raw}'을(를) 찾을 수 없음`);
    return found;
  };
  const run: Run = {
    id,
    format: 'video',
    person: info.get('유튜버') || null,
    server: info.get('서버') || null,
    // 원래 이름이 괄호로 붙는다
    scenario: find('시나리오', (raw) => names.scenario(raw.replace(/\s*\(.*\)$/, ''))),
    // 용도 줄이 없는 자료는 모두 본육성이다(data/README.md)
    purpose: info.get('용도')?.includes('인자작') ? 'factor' : 'main',
    trainee: find('육성 우마무스메', names.card),
    supports: [1, 2, 3, 4, 5, 6].map((n) => {
      const slot = names.slot(info.get(`서포트 카드 ${n}`) ?? '');
      if (slot.name && !slot.id)
        say(`서포트 카드 ${n}`, `'${slot.name}'을(를) 하나로 찾을 수 없음`);
      return slot.id;
    }),
    targets: null,
    final: finalOf(info.get(`최종 스탯 (${STAT_NAMES.join('/')})`) ?? ''),
    coreSkills: [],
    turns: [],
    events: [],
    skills: [],
  };
  const lv = new Map<string, number>();
  /** 앞 턴의 이벤트 */
  let last: Effect[] = [];
  const builtPt: Built[] = [];
  for (const cells of rows.slice(top + 1)) {
    if (cells.length < cols.length) continue; // 끝의 메모 줄
    const row: Row = Object.fromEntries(cols.map((c, i) => [c, (cells[i] ?? '').trim()]));
    const label = row['연차·월·전후반']!;
    const debut = pick(label, /데뷔까지 (\d+)턴/);
    const turnsLeft = label.endsWith('데뷔전 당일') ? 0 : debut;
    const turn =
      debut != null ? 12 - debut : turnsLeft === 0 ? 12 : (parseTrainingDate(label)?.turn ?? null);
    if (turn == null) say(label, '몇 번째 턴인지 읽을 수 없음');
    const timeText = row['시각']!;
    const time = /^(\d+:)?\d+:\d{2}$/.test(timeText)
      ? timeText.split(':').reduce((sum, x) => sum * 60 + Number(x), 0)
      : null;
    const pressed = row['훈련별 정보(눌러 본 훈련만)']!;
    const known = pressed !== '모름';
    const list = known && pressed !== '안 눌러 봄' ? pressed.split(' | ') : [];
    const trainings = list.flatMap((t) => {
      const r = trainingOf(t.trim());
      if (!r) say(label, `훈련을 읽을 수 없음: ${t}`);
      return r ?? [];
    });
    const at = { label, turn };
    const own = eventsOf(row['이벤트 선택지·결과']!, at);
    const outing = eventsOf(row['외출 선택지·결과']!, at);
    const action = actionOf(row['실제 행동']!);
    const t: TurnRow = {
      ...at,
      turnsLeft,
      time,
      timeText,
      energy: int(row['체력(%)']!),
      mood: parseMood(row['컨디션']!),
      stats: STAT_NAMES.map((n) => int(row[n]!)),
      skillPt: int(row['스킬Pt']!),
      goal: null,
      evalTurns: pick(row['평가회까지 남은 턴']!, /^(\d+)턴/),
      plan: planOf(turn, row['발전Pt']!, row['다음 특훈권까지 남은 양']!),
      special: specialOf(row['섬 특훈(특훈권 수/우정 수)']!),
      ...action,
      hasReason: false,
      unsure: row['확실함'] !== '확실',
      trainings,
      trainingsKnown: known,
      quiet: !own.effects.length && !outing.effects.length && !row['실제 행동']!.includes('실패'),
    };
    build(t, row['발전Pt']!, row['다음 특훈권까지 남은 양']!);
    // 외출의 결과가 먼저이고 이어서 다른 이벤트가 온다
    const effects = [...outing.effects, ...own.effects];
    const before = run.turns.at(-1);
    if (before) traceBack(last, before.turn != null && before.turn + 1 === turn ? t : undefined);
    last = effects;
    run.turns.push(t);
    builtPt.push({
      pt: int(row['발전Pt']!),
      said: pick(row['이벤트 선택지·결과']!, /발전Pt\+(\d+)/),
    });
    run.events.push(...effects.flatMap((e) => e.row ?? []));
    for (const { name, up } of [...own.hints, ...outing.hints]) {
      if (name === '이름 못 읽음' || name === '모름') continue;
      const skillId = names.skill(name);
      if (!skillId) {
        say(label, `스킬 '${name}'을(를) 찾을 수 없음`);
        continue;
      }
      // 기록에는 오른 단계만 있다
      const hintLv = Math.min(5, (lv.get(skillId) ?? 0) + up);
      lv.set(skillId, hintLv);
      const hint: SkillRow = { ...at, time: null, timeText: '', kind: 'hint', skillId, hintLv };
      run.skills.push(hint);
    }
  }
  beforeGoal(run.turns, builtPt);
  return { run, problems };
}
