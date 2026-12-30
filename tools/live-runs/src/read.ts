/**
 * CSV 여섯 개 → 육성마다의 기록과 문제. 빈칸은 null(모름)이고 0으로 바꾸지 않는다. 읽을 수 없는 값도 모름으로 두고 알린다.
 * 이름은 여기서 id로 바꾼다(못 찾으면 null)
 */
import { parseMood, parseTrainingDate, STAT_KEYS, type Mood } from '@uma/domain/training';
import type { HudGoal } from '@uma/schema/capture';
import { parseCsv } from './csv.ts';
import { FILE_NAMES, FILES, STAT_NAMES, type FileName } from './format.ts';
import type { Names } from './names.ts';
import type { Moment, Problem, Run, TrainingRow, TurnRow } from './run.ts';

export type Files = Partial<Record<FileName, string>>;

type Row = Record<string, string>;
type Note = (where: string, text: string) => void;

/** 첫 줄의 제목으로 칸을 찾는다. 없는 칸은 빈칸으로 읽고 한 번만 알린다 */
function table(name: FileName, text: string | undefined, problems: Problem[]): Row[] {
  const say = (t: string) => problems.push({ run: null, where: `${name}.csv`, text: t });
  if (text === undefined) {
    say('파일이 없음');
    return [];
  }
  const [head = [], ...rows] = parseCsv(text);
  const cols = head.map((h) => h.trim());
  const { need, more }: { need: readonly string[]; more: readonly string[] } = FILES[name];
  const lost = need.filter((c) => !cols.includes(c));
  if (lost.length) {
    say(`꼭 있어야 할 칸이 없어 읽지 않음: ${lost.join(', ')}`);
    return [];
  }
  const absent = more.filter((c) => !cols.includes(c));
  if (absent.length) say(`없는 칸은 모름으로 읽음: ${absent.join(', ')}`);
  const extra = cols.filter((c) => c && !need.includes(c) && !more.includes(c));
  if (extra.length) say(`쓰지 않는 칸: ${extra.join(', ')}`);
  return rows.map((r, i) => {
    if (r.length !== cols.length)
      say(`${i + 2}번째 줄의 칸 수가 제목과 다름(${r.length}/${cols.length})`);
    return Object.fromEntries(
      [...need, ...more].map((c) => [c, (r[cols.indexOf(c)] ?? '').trim()]),
    );
  });
}

/** 숫자 칸. 빈칸은 null이고, 숫자가 아니거나 범위를 벗어나면 알리고 null */
function num(row: Row, col: string, note: Note, max = 9999): number | null {
  const raw = row[col]!;
  if (!raw) return null;
  const v = Number(raw.replace(/[,%]/g, ''));
  if (Number.isInteger(v) && v >= 0 && v <= max) return v;
  note(col, `'${raw}'을(를) 0~${max}의 숫자로 읽을 수 없음`);
  return null;
}
function yes(row: Row, col: string, note: Note): boolean | null {
  const raw = row[col]!;
  if (raw === '예' || raw === '아니오') return raw === '예';
  if (raw) note(col, `'${raw}'은(는) 예/아니오가 아님`);
  return null;
}
function oneOf<T>(row: Row, col: string, values: Record<string, T>, note: Note): T | null {
  const raw = row[col]!;
  if (raw in values) return values[raw]!;
  if (raw) note(col, `'${raw}'은(는) 모르는 값(${Object.keys(values).join('·')})`);
  return null;
}
function mood(row: Row, note: Note): Mood | null {
  const raw = row['의욕']!;
  const m = raw ? parseMood(raw) : null;
  if (raw && !m) note('의욕', `'${raw}'을(를) 읽을 수 없음`);
  return m;
}
function time(row: Row, note: Note): number | null {
  const raw = row['시각']!;
  if (!raw) return null;
  if (/^(\d+:)?\d{1,2}:\d{2}$/.test(raw))
    return raw.split(':').reduce((sum, x) => sum * 60 + Number(x), 0);
  note('시각', `'${raw}'은(는) 분:초가 아님`);
  return null;
}

/** 목표 칸 두 줄. 아랫줄이 없거나 모르는 글자면 상태는 null */
export function parseGoal(raw: string): HudGoal | null {
  if (!raw) return null;
  const fans = /앞으로\s*([\d,]+)\s*명/.exec(raw);
  const status = fans
    ? 'short'
    : /출전\s*조건\s*달성/.test(raw)
      ? 'entry'
      : /목표\s*달성/.test(raw)
        ? 'done'
        : null;
  return {
    text: raw.split('/')[0]!.trim() || null,
    status,
    fansLeft: fans ? Number(fans[1]!.replaceAll(',', '')) : null,
  };
}

const moment = (row: Row, note: Note): Moment & { turnsLeft: number | null } => {
  const label = row['턴']!;
  const turnsLeft = num(row, '남은턴', note, 72);
  const turn = parseTrainingDate(label, null, turnsLeft)?.turn ?? null;
  return { label, turnsLeft, turn, time: time(row, note), timeText: row['시각'] ?? '' };
};

const special = (row: Row, note: Note): TurnRow['special'] => {
  const raw = row['섬특훈권']!;
  const count = raw === '잠김' ? null : num(row, '섬특훈권', note, 9);
  const state = raw === '잠김' ? 'locked' : count == null ? null : count > 0 ? 'ready' : 'none';
  return {
    state,
    friends: num(row, '섬특훈우정', note, 6),
    hint: yes(row, '섬특훈힌트', note),
  };
};

/** 이름 여럿은 `/`로 잇는다 */
const splitNames = (raw: string) =>
  raw
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

function trainingRow(row: Row, names: Names, note: Note): TrainingRow | null {
  const stat = oneOf(
    row,
    '훈련',
    Object.fromEntries(STAT_NAMES.map((n, i) => [n, STAT_KEYS[i]!])),
    note,
  );
  if (!stat) return null;
  const hintCards = splitNames(row['힌트카드']!).flatMap((card) => {
    const id = names.support(card);
    if (!id) note('힌트카드', `'${card}'을(를) 찾을 수 없음`);
    return id ?? [];
  });
  return {
    stat,
    pressed: yes(row, '눌러봄', note),
    gains: STAT_NAMES.map((n) => num(row, n, note, 500)),
    skillPt: num(row, '스킬Pt', note, 500),
    failRate: num(row, '실패율', note, 100),
    friendship: yes(row, '우정훈련', note),
    friends: num(row, '우정인원', note, 6),
    bond: num(row, '쌓을인원', note, 6),
    hint: yes(row, '힌트', note),
    hintCards,
    build: {
      gain: num(row, '건설Pt', note),
      left: num(row, '건설남은Pt', note),
      goal: oneOf(row, '건설목표', { 특훈권: 'ticket', 완성: 'plan', 달성: 'done' } as const, note),
    },
  };
}

export function readRuns(files: Files, names: Names): { runs: Run[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const read = Object.fromEntries(
    FILE_NAMES.map((n) => [n, table(n, files[n], problems)]),
  ) as Record<FileName, Row[]>;
  const noteOf =
    (run: string, where: string): Note =>
    (col, text) =>
      problems.push({ run, where: `${where} ${col}`.trim(), text });

  const runs = new Map<string, Run>();
  for (const row of read.육성정보) {
    const id = row['육성번호']!;
    const note = noteOf(id, '육성정보');
    if (!id || runs.has(id)) {
      note('육성번호', id ? '같은 번호가 또 있어 뒤의 것은 읽지 않음' : '비어 있음');
      continue;
    }
    const find = <T>(col: string, get: (raw: string) => T | null): T | null => {
      const raw = row[col]!;
      const found = raw ? get(raw) : null;
      if (raw && !found) note(col, `'${raw}'을(를) 찾을 수 없음`);
      return found;
    };
    /** `1600//1200//900` */
    const statsOf = (col: '목표스탯' | '최종스탯'): Run['targets'] => {
      if (!row[col]) return null;
      const cells = row[col].split('/');
      if (cells.length === 5)
        return Object.fromEntries(
          STAT_KEYS.map((k, i) => [k, num({ [col]: cells[i]!.trim() }, col, note)]),
        ) as Run['targets'];
      note(col, '다섯 칸이 아니라 쓰지 않음');
      return null;
    };
    runs.set(id, {
      id,
      format: 'tables',
      person: row['채널'] || null,
      server: row['서버'] || null,
      scenario: find('시나리오', names.scenario),
      purpose: oneOf(row, '목적', { 본육성: 'main', 인자작: 'factor', 모름: null } as const, note),
      trainee: find('육성마', names.card),
      supports: [1, 2, 3, 4, 5, 6].map((n) => find(`서포트${n}`, names.support)),
      targets: statsOf('목표스탯'),
      final: statsOf('최종스탯'),
      coreSkills: splitNames(row['핵심스킬']!).flatMap((s) => {
        const skill = names.skill(s);
        if (!skill) note('핵심스킬', `'${s}'을(를) 찾을 수 없음`);
        return skill ?? [];
      }),
      turns: [],
      events: [],
      skills: [],
    });
  }

  /** 이 줄의 육성과 알림. 육성정보에 없는 번호면 null */
  const missing = new Set<string>();
  const of = (row: Row, file: FileName) => {
    const id = row['육성번호']!;
    const run = runs.get(id);
    if (!run && !missing.has(`${file}|${id}`)) {
      missing.add(`${file}|${id}`);
      problems.push({ run: id, where: file, text: '육성정보에 없는 번호라 읽지 않음' });
    }
    return run && { run, note: noteOf(id, `${file} ${row['턴'] ?? ''}`.trim()) };
  };

  const keyOf = (row: Row) => `${row['육성번호']}|${row['턴']}|${row['남은턴']}`;
  const byKey = new Map<string, TurnRow>();
  for (const row of read.턴) {
    const at = of(row, '턴');
    if (!at) continue;
    const { run, note } = at;
    const when = moment(row, note);
    if (when.turn == null) note('', '몇 번째 턴인지 읽을 수 없음');
    if (byKey.has(keyOf(row))) {
      note('', '같은 턴이 또 있어 뒤의 것은 읽지 않음');
      continue;
    }
    const turn: TurnRow = {
      ...when,
      energy: num(row, '체력', note, 100),
      mood: mood(row, note),
      stats: STAT_NAMES.map((n) => num(row, n, note)),
      skillPt: num(row, '스킬Pt', note),
      goal: parseGoal(row['목표칸']!),
      evalTurns: num(row, '평가회남은턴', note, 72),
      plan: null,
      special: special(row, note),
      action: row['행동']!,
      target: row['대상']!,
      hasReason: !!row['이유'],
      unsure: row['확신'] === '애매',
      trainings: [],
      trainingsKnown: true,
      quiet: null,
    };
    run.turns.push(turn);
    byKey.set(keyOf(row), turn);
  }
  for (const row of read.훈련) {
    const at = of(row, '훈련');
    if (!at) continue;
    const turn = byKey.get(keyOf(row));
    if (!turn) {
      at.note(row['훈련']!, '턴.csv에 없는 턴이라 읽지 않음');
      continue;
    }
    const t = trainingRow(row, names, (col, text) => at.note(`${row['훈련']} ${col}`, text));
    if (t) turn.trainings.push(t);
  }
  for (const row of read.이벤트) {
    const at = of(row, '이벤트');
    if (!at) continue;
    const { run, note } = at;
    const card = row['카드'] ? names.owner(row['카드']) : null;
    if (row['카드'] && !card && row['카드'] !== '공통')
      note('카드', `'${row['카드']}'을(를) 찾을 수 없음`);
    const choices = [1, 2, 3, 4, 5].map((n) => row[`선택지${n}`]!);
    const picked = num(row, '고른번호', note, 5);
    if (picked === 0) note('고른번호', '1부터 세어야 함');
    run.events.push({
      ...moment(row, note),
      title: row['이벤트']!,
      card,
      energy: num(row, '체력', note, 100),
      mood: mood(row, note),
      choices: choices.filter(Boolean),
      picked: picked ? picked - 1 : null,
    });
  }
  for (const row of read.스킬) {
    const at = of(row, '스킬');
    if (!at) continue;
    const { run, note } = at;
    const kind = oneOf(row, '종류', { 힌트: 'hint', 배움: 'learn' } as const, note);
    const skillId = names.skill(row['스킬']!);
    if (!skillId) note('스킬', `'${row['스킬']}'을(를) 찾을 수 없음`);
    if (kind)
      run.skills.push({ ...moment(row, note), kind, skillId, hintLv: num(row, '힌트Lv', note, 5) });
  }
  return { runs: [...runs.values()], problems };
}
