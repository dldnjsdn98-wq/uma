/** 읽은 자료의 모순. 고치지 않고 알리기만 한다 */
import { STAT_KEYS } from '@uma/domain/training';
import { STAT_NAMES } from './format.ts';
import { eventIdOf, type Context } from './input.ts';
import { statOf } from './judge.ts';
import type { Problem, TurnRow } from './run.ts';

const spot = (t: Pick<TurnRow, 'label' | 'turnsLeft' | 'timeText'>) =>
  `${t.label}${t.turnsLeft != null ? ` 남은 ${t.turnsLeft}턴` : ''}${t.timeText ? ` (${t.timeText})` : ''}`;

export function checkRun(c: Context): Problem[] {
  const { run, timeline, events } = c;
  const out: Problem[] = [];
  const say = (where: string, text: string) => out.push({ run: run.id, where, text });

  run.turns.forEach((t, k) => {
    const where = spot(t);
    const before = run.turns.slice(0, k).findLast((x) => x.turn != null);
    if (before && t.turn != null && t.turn <= before.turn!)
      say(where, `턴 순서가 맞지 않음: 앞줄이 ${spot(before)}`);
    const past = run.turns.slice(0, k).findLast((x) => x.time != null);
    if (past && t.time != null && t.time < past.time!)
      say(where, `시각이 앞줄(${past.timeText})보다 빠름`);
    const kinds = new Set(t.trainings.map((r) => r.stat));
    if (run.format === 'tables' && (t.trainings.length !== 5 || kinds.size !== 5))
      say(where, `훈련.csv의 줄이 다섯 훈련 한 줄씩이 아님(${t.trainings.length}줄)`);
    for (const r of t.trainings) {
      const name = STAT_NAMES[STAT_KEYS.indexOf(r.stat)]!;
      if (r.pressed === false && [...r.gains, r.skillPt, r.failRate].some((v) => v != null))
        say(where, `${name}: 눌러 보지 않았는데 상승량이나 실패율이 있음`);
      if (r.friendship === false && (r.friends ?? 0) > 0)
        say(where, `${name}: 우정 훈련이 아닌데 우정인원이 ${r.friends}명`);
      if (r.pressed && r.friendship && r.friends === 0)
        say(where, `${name}: 우정 훈련인데 우정인원이 0명`);
    }
    if (t.action !== '훈련') return;
    const stat = statOf(t.target);
    if (!stat) return say(where, `고른 훈련 '${t.target}'을(를) 읽을 수 없음`);
    const chosen = t.trainings.find((r) => r.stat === stat);
    if (chosen && !chosen.pressed)
      say(where, `고른 훈련 ${t.target}을(를) 눌러 보지 않은 것으로 적음`);
    // 바로 다음 턴의 값과 견준다. 그 사이에 적힌 이벤트나 배움이 있으면 견줄 수 없다
    const next = run.turns[k + 1];
    if (!chosen?.pressed || !next || t.turn == null || next.turn !== t.turn + 1) return;
    const between = (p: { at: number }) => p.at > 2 * k && p.at <= 2 * k + 2;
    if (t.quiet === false || timeline.events.some(between)) return;
    const learned = timeline.skills.some((p) => between(p) && p.row.kind === 'learn');
    // 영상별 자료에는 배운 스킬이 없어, Pt가 줄었으면 배운 것으로 본다
    const bought = run.format === 'video' && (next.skillPt ?? 0) < (t.skillPt ?? 0);
    const now = [...t.stats, learned || bought ? null : t.skillPt];
    const then = [...next.stats, next.skillPt];
    const gains = [...chosen.gains, chosen.skillPt];
    const wrong = [...STAT_NAMES, '스킬 Pt'].flatMap((name, i) => {
      const [a, b, g] = [now[i], then[i], gains[i]];
      return a != null && b != null && g != null && b - a !== g ? [`${name} ${a}+${g}≠${b}`] : [];
    });
    if (wrong.length)
      say(
        where,
        `다음 턴의 값과 다름: ${wrong.join(', ')} (훈련 실패나 선택지 없는 이벤트면 괜찮음)`,
      );
  });

  for (const row of timeline.lost)
    say(row.label || '턴 모름', '어느 턴의 것인지 알 수 없어 쓰지 않음(이벤트나 스킬)');
  for (const { row } of timeline.events) {
    const where = `${row.label}${row.timeText ? ` (${row.timeText})` : ''}`;
    const id = eventIdOf(c, row);
    const count = id ? events.byId(id)!.event.choices.length : null;
    if (!id) say(where, `이벤트 '${row.title}'을(를) 찾지 못했거나 여럿이 맞음`);
    else if (row.choices.length && row.choices.length !== count)
      say(where, `'${row.title}'의 선택지 수가 자료와 다름(${row.choices.length}/${count})`);
    if (
      run.format === 'tables' &&
      row.picked != null &&
      row.picked >= (count ?? (row.choices.length || 5))
    )
      say(where, `'${row.title}'의 고른번호 ${row.picked + 1}번이 없는 선택지임`);
  }
  return out;
}
