/** 선택지 추천(TRN-15) → 표시용 값(직렬화 가능). 앱 화면과 오버레이·버블이 같은 값을 쓴다 */
import {
  STAT_KEYS,
  type ChoiceAdvice,
  type HintGrade,
  type NoChoice,
  type StatName,
} from '@uma/domain/training';
import { m } from './messages.ts';

export interface ChoiceAdviceView {
  choiceIndex: number;
  /** 이유 한 문장(`REASON_MAX`자까지) */
  reason: string;
}

/** 이유의 길이 상한(공백 포함, 사용자 결정 2026-12-25) */
export const REASON_MAX = 40;

/** 이름을 넣은 문장이 길면 이름을 한 글자씩 줄인다 */
function fit(name: string, text: (name: string) => string): string {
  const chars = [...name];
  for (let n = chars.length; n > 0; n--) {
    const short = n === chars.length ? name : `${chars.slice(0, n).join('').trimEnd()}…`;
    if ([...text(short)].length <= REASON_MAX) return text(short);
  }
  return text('…');
}

/** 스탯 이름 + 을·를(근성·지능만 받침이 있다) */
const object = (s: StatName) => {
  const name = m.stats[STAT_KEYS.indexOf(s)]!;
  return name + (/[성능]$/.test(name) ? '을' : '를');
};

/** "핵심 '발판' 외 2개" */
const skillsText = (grade: HintGrade, count: number) => (name: string) =>
  `${grade === 'any' ? '' : `${m.choice.grade[grade]} `}'${name}'${count > 1 ? ` 외 ${count - 1}개` : ''}`;

/** 해로운 효과. 없으면 null */
function harmText({ chainEnds, statuses: [status] }: ChoiceAdvice['harm']): string | null {
  const t = m.choice.harm;
  if (chainEnds && status) return t.both(status);
  if (chainEnds) return t.ends(chainEnds === 'sure');
  return status ? t.status(status) : null;
}

export function choiceAdviceView({
  choiceIndex,
  reason: r,
  branched,
  harm,
}: ChoiceAdvice): ChoiceAdviceView {
  const t = m.choice;
  const bad = harmText(harm);
  const text = (): string => {
    switch (r.kind) {
      case 'guide':
        return bad ? t.guideBut(bad) : fit(r.name, t.guide);
      case 'hint': {
        const skills = skillsText(r.grade, r.names.length);
        return fit(r.names[0]!, (name) => {
          const [status] = harm.statuses;
          if (harm.chainEnds && status) return t.hintRisks(skills(name), status);
          if (branched && harm.chainEnds === 'maybe') return t.hintMaybeEnds(skills(name));
          if (bad) return t.hintBut(skills(name), branched, bad);
          return branched ? t.hintBranched(skills(name)) : t.hint(skills(name));
        });
      }
      case 'chain': {
        const skills = skillsText(r.grade, r.names.length);
        return fit(r.names[0]!, (name) =>
          branched ? t.chainBranched(skills(name)) : t.chain(skills(name)),
        );
      }
      case 'energy':
        return t.energy(r.energy, r.gain);
      case 'mood':
        return t.mood(m.mood[r.mood] ?? r.mood);
      case 'build':
        return r.gain > 0 ? t.build(r.gain) : t.buildKept;
      case 'skillPt':
        return r.short ? t.pointsShort(r.gain) : t.points(r.gain);
      case 'stat': {
        const [first, second] = r.fills;
        return second
          ? t.stats(`${m.stats[STAT_KEYS.indexOf(first!.stat)]!}·${object(second.stat)}`)
          : t.stat(object(first!.stat), first!.gain);
      }
      case 'bond': {
        const others = r.names.length > 1 ? ` 외 ${r.names.length - 1}명` : '';
        return fit(r.names[0] ?? '', (name) =>
          (r.gain > 0 ? t.bond : t.bondKept)(name + others, r.more),
        );
      }
    }
  };
  return { choiceIndex, reason: text() };
}

/** 견줬지만 권하지 않는 까닭 한 줄(`REASON_MAX`자까지) */
export function noChoiceText(n: NoChoice): string {
  const t = m.choice.none;
  switch (n.why) {
    case 'unread':
      return t.unread[n.what];
    case 'harm':
      return `${t.good[n.of]} ${harmText(n.harm)!}`;
    case 'trade':
      return `${t.good[n.of]} ${t.lose[n.lose]}`;
    default:
      return t[n.why];
  }
}
