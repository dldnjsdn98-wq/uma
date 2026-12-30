/** 분석 결과 → 화면 문구(순수 함수) */
import { GRADE_LABELS } from '@uma/domain/grades';
import type {
  CheckStatus,
  RunnerAnalysis,
  RunnerCheck,
  RunnerGuide,
  RunnerStamina,
} from '@uma/domain/runner-analysis';
import type { Goal, StatKeyName } from '@uma/schema/goal';
import type { IconName } from '@uma/schema';
import type { BadgeTone } from '@uma/ui';
import { m } from './messages.ts';

export type SkillNames = (id: string) => string;

export const STATUS_TONE: Record<CheckStatus, BadgeTone> = {
  fail: 'danger',
  unknown: 'warn',
  pass: 'ok',
};
export const STATUS_ICON: Record<CheckStatus, IconName> = {
  fail: 'error',
  unknown: 'warning',
  pass: 'success',
};

const APTITUDE_ORDER = ['ground', 'distance', 'style'];
const targetOrder = (c: RunnerCheck) =>
  c.kind === 'aptitude' ? APTITUDE_ORDER.indexOf(c.target) : 0;

const grade = (g: number) => GRADE_LABELS[g] ?? '?';
const statNames = (keys: readonly StatKeyName[]) => keys.map((k) => m.stats[k]).join(', ');

export function staminaText(s: RunnerStamina): string {
  if (s.kind === 'missing') return s.gaps.map((g) => m.stamina.gaps[g]).join(', ');
  const now = m.verdict[s.result.verdict];
  return s.best && s.best.verdict !== s.result.verdict
    ? m.stamina.late(now, m.verdict[s.best.verdict])
    : now;
}

function triggerTitle(kinds: readonly ('unique' | 'evolution')[]): string {
  return kinds.length > 1 ? m.checks.trigger.both : m.checks.trigger[kinds[0] ?? 'unique'];
}

/** 점검 항목 한 줄: 제목과 값 */
export function checkText(
  c: RunnerCheck,
  a: Pick<RunnerAnalysis, 'stamina'>,
  names: SkillNames,
): { title: string; value: string } {
  const t = m.checks;
  switch (c.kind) {
    case 'trigger': {
      const text = c.need.owned ? t.trigger.have : t.trigger.missing;
      const value = c.status === 'unknown' ? t.noSkills : text(names(c.need.skillId));
      return { title: triggerTitle(c.need.kinds), value };
    }
    case 'required':
      return { title: t.required, value: t.count(c.have, c.total) };
    case 'aptitude':
      return {
        title: t.aptitude(m.aptitudes[c.key]),
        value:
          c.status === 'unknown'
            ? t.noGrade
            : t.grade(grade(c.rule.actual), grade(c.rule.required)),
      };
    case 'stamina':
      return { title: t.stamina, value: staminaText(a.stamina) };
    case 'recovery':
      return {
        title: t.recovery,
        value:
          c.status === 'unknown' ? t.noSkills : t.recoveryValue(c.rule.actual, c.rule.required),
      };
    case 'acceleration':
      return {
        title: t.acceleration,
        value:
          c.status === 'unknown' ? t.noSkills : t.accelerationValue(c.rule.actual, c.rule.required),
      };
    case 'stats': {
      const parts = [
        c.short.length > 0 && t.statShort(statNames(c.short)),
        c.empty.length > 0 && t.statEmpty(statNames(c.empty)),
      ].filter((x) => x !== false);
      return { title: t.stats, value: parts.join(', ') || t.statOk };
    }
  }
}

export function countByStatus(checks: readonly RunnerCheck[]): Record<CheckStatus, number> {
  const out: Record<CheckStatus, number> = { fail: 0, unknown: 0, pass: 0 };
  for (const c of checks) out[c.status]++;
  return out;
}

/**
 * 점검 결과 한 문장. 하나도 모르면 점검한 것처럼 말하지 않고 무엇을 하면 되는지 적는다
 * @param review 사진에서 읽고 아직 확인하지 않은 값의 수
 */
export function headline(checks: readonly RunnerCheck[], review: number): string {
  const { fail, unknown, pass } = countByStatus(checks);
  const t = m.headline;
  if (fail + pass === 0) return review > 0 ? t.photo(review) : t.empty;
  if (fail > 0) return unknown > 0 ? t.shortUnknown(fail, unknown) : t.short(fail, fail + pass);
  return unknown > 0 ? t.okUnknown(pass, unknown) : t.ok(pass);
}

/**
 * 지금 할 일(화면의 주요 버튼): 읽은 값 확인 → 스킬 넣기 → 덱에서 카드 찾기 → 남은 빈 값.
 * 모두 갖췄으면 null
 * @param cards 덱에서 찾을 수 있는 스킬의 수
 */
export function nextStep(
  { hasSkills, checks }: Pick<RunnerAnalysis, 'hasSkills' | 'checks'>,
  review: number,
  cards: number,
): 'confirm' | 'fill' | 'cards' | null {
  if (review > 0) return 'confirm';
  if (!hasSkills) return 'fill';
  if (cards > 0) return 'cards';
  return checks.some((c) => c.status === 'unknown') ? 'fill' : null;
}

export interface CompareCell {
  text: string;
  /** 판정이 있는 줄만 */
  status: CheckStatus | null;
}
export interface CompareRow {
  key: string;
  label: string;
  cells: readonly CompareCell[];
}

/** 핵심을 고른 곳(RUN-03) */
export function basisText(kind: RunnerGuide['kind'] | null, pace: Goal['pace']): string {
  const from = m.next.basisFrom;
  return kind === 'common' ? from.common(m.paces[pace]) : from[kind ?? 'goal'];
}

/** 비교표(RUN-04). 점수나 순위는 만들지 않는다 */
export function compareRows(
  list: readonly RunnerAnalysis[],
  names: SkillNames,
  pace: Goal['pace'],
): CompareRow[] {
  const none: CompareCell = { text: m.compare.empty, status: null };
  const row = (key: string, label: string, cell: (a: RunnerAnalysis) => CompareCell) => ({
    key,
    label,
    cells: list.map(cell),
  });
  const count = (c: { have: number; total: number }): CompareCell =>
    c.total > 0 ? { text: m.checks.count(c.have, c.total), status: null } : none;
  /** 점검 목록은 부족한 것이 앞이라 첫 항목이 가장 나쁜 상태다 */
  const check =
    (kind: RunnerCheck['kind'], textOf: (c: RunnerCheck, a: RunnerAnalysis) => string) =>
    (a: RunnerAnalysis): CompareCell => {
      const found = a.checks.filter((c) => c.kind === kind);
      const worst = found[0];
      return worst
        ? {
            status: worst.status,
            text: [...found]
              .sort((x, y) => targetOrder(x) - targetOrder(y))
              .map((c) => textOf(c, a))
              .join(', '),
          }
        : none;
    };
  const value = (c: RunnerCheck, a: RunnerAnalysis) => checkText(c, a, names).value;
  const aptitude = (c: RunnerCheck) =>
    c.kind === 'aptitude'
      ? `${m.aptitudes[c.key]} ${c.status === 'unknown' ? m.checks.noGrade : grade(c.rule.actual)}`
      : '';
  const stamina = (_: RunnerCheck, a: RunnerAnalysis) =>
    a.stamina.kind === 'missing' ? m.compare.gaps : staminaText(a.stamina);
  const stats = (list[0]?.stats ?? []).map(({ key }) =>
    row(`stat:${key}`, m.stats[key], (a) => {
      const s = a.stats.find((x) => x.key === key)!;
      if (s.value == null) return none;
      const diff = s.diff != null && s.diff < 0 ? ` (${m.detail.diff(s.diff)})` : '';
      return { text: `${s.value.toLocaleString('ko-KR')}${diff}`, status: null };
    }),
  );
  const rows = [
    ...stats,
    row('required', m.compare.required, (a) => count(a.coverage.required)),
    row('core', m.compare.core, (a) => count(a.coverage.core)),
    // 주자마다 맞는 공략이 달라 핵심의 전체 수가 다를 수 있다
    ...(list.some((a) => a.guideKind)
      ? [
          row('basis', m.compare.basis, (a) => ({
            text: basisText(a.guideKind, pace),
            status: null,
          })),
        ]
      : []),
    row('trigger', m.compare.trigger, check('trigger', value)),
    row('aptitude', m.editor.aptitudes, check('aptitude', aptitude)),
    row('stamina', m.compare.stamina, check('stamina', stamina)),
    row('recovery', m.compare.recovery, check('recovery', value)),
    row('acceleration', m.compare.acceleration, check('acceleration', value)),
  ];
  // 모든 주자가 비었으면 줄을 두지 않는다
  return rows.filter((r) => r.cells.some((c) => c !== none));
}
