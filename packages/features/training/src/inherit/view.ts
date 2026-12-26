/** 계승 인자 선택의 추천(TRN-16) → 표시용 값(직렬화 가능). 이유는 한 문장, 40자(공백 포함)를 넘지 않는다 */
import { APTITUDE_NAMES } from '@uma/domain/grades';
import { STAT_KEYS } from '@uma/domain/training';
import type { InheritAdvice, InheritDiff, InheritEdge } from '@uma/domain/training-advice';
import { REASON_MAX } from '../advice/choice-text.ts';
import { m } from '../messages.ts';

export interface InheritRow {
  label: string;
  mark: 'aim' | 'unused' | null;
  values: [string, string];
}

export interface InheritView {
  /** 권하는 후보. 없으면 null */
  pick: 0 | 1 | null;
  title: string;
  reason: string;
  /** ⓘ */
  help: string;
  /** 서로 다른 것만 */
  rows: InheritRow[];
}

const t = m.inherit;
const amount = ({ by, more }: InheritEdge, text = (n: number) => String(n)) =>
  more ? t.atLeast(text(by)) : text(by);

/** 이름이 길면 줄여서 문장을 40자 안에 넣는다 */
function named(names: readonly string[], text: (skills: string) => string): string {
  const [first = t.unknownSkill] = names;
  const rest = names.length > 1 ? ` 외 ${names.length - 1}개` : '';
  const say = (name: string) => text(`'${name}'${rest}`);
  const room = REASON_MAX - say('').length;
  return say(first.length > room ? `${first.slice(0, room - 1).trimEnd()}…` : first);
}

function reasonText(e: InheritEdge, nameOf: (id: string) => string, factor: boolean): string {
  switch (e.point) {
    case 'aptitude':
      return t.reason.aptitude(e.aptitudes.map((k) => APTITUDE_NAMES[k]).join('·'));
    case 'key':
    case 'core':
      return named(e.skills.map(nameOf), t.reason[e.point]);
    case 'skill':
      return t.reason.skill(amount(e, t.count));
    case 'level':
      return (factor ? t.reason.anyLevel : t.reason.level)(amount(e));
    case 'stat':
      return t.reason.stat(amount(e));
  }
}

const pointText = (e: InheritEdge) =>
  e.point === 'aptitude'
    ? t.point.aptitude(e.aptitudes.map((k) => APTITUDE_NAMES[k]).join('·'))
    : e.point === 'level' || e.point === 'stat'
      ? t.point[e.point](amount(e, t.up))
      : t.point[e.point](amount(e, t.count));

function rowOf(d: InheritDiff, nameOf: (id: string) => string): InheritRow {
  const text = (up: (n: number) => string) =>
    d.values.map((v) => (v == null ? t.unread : v ? up(v) : t.none)) as [string, string];
  switch (d.kind) {
    case 'aptitude':
      return {
        label: t.aptitudeRow(APTITUDE_NAMES[d.key]),
        mark: d.aim ? 'aim' : null,
        values: text(t.up),
      };
    case 'hint':
      return { label: nameOf(d.skillId), mark: d.use ? null : 'unused', values: text(t.levelUp) };
    case 'stat':
      return { label: m.stats[STAT_KEYS.indexOf(d.stat)]!, mark: null, values: text(t.up) };
  }
}

export function inheritView(
  a: InheritAdvice,
  { nameOf, factorRun }: { nameOf: (skillId: string) => string; factorRun: boolean },
): InheritView {
  const other = a.pick === 0 ? 1 : 0;
  const rival = a.pick == null ? [] : a.better[other];
  const byAptitude = a.reason?.point === 'aptitude';
  return {
    pick: a.pick,
    title: a.pick != null ? t.offer(a.pick) : a.why === 'same' ? t.same : t.unsure,
    reason: a.reason ? reasonText(a.reason, nameOf, factorRun) : t.why[a.why ?? 'same'],
    help: [
      ...(rival.length ? [t.better(other, rival.map(pointText).join(', '))] : []),
      ...(byAptitude ? [t.help.aptitude] : []),
      factorRun ? t.help.factor : t.help.main,
    ].join('. '),
    rows: a.diff.map((d) => rowOf(d, nameOf)),
  };
}
