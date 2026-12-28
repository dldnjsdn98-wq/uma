/**
 * 추천의 진단 한 줄(설정 '인식 진단'을 켰을 때만). 확인표 도구가 읽으므로 모양을 바꾸지 않는다.
 * `UmaCapture advice turn=61 pick=training:wit/best alt=rest/energy more=power needs=n row=n`
 * 숫자와 id만 적는다: 이유의 글, 레이스·스킬·기믹의 이름은 넣지 않는다. 순수 계산
 */
import type { TurnChoice, TurnPlan } from '@uma/domain/training-advice';

type Training = Extract<TurnChoice, { kind: 'training' }>;

/** 화면의 이유와 같은 순서로 본다(`choice-text.ts`) */
const trainingWhy = (c: Training) =>
  c.best ? 'best' : c.fillsMost ? 'fills' : c.onlySafe ? 'safe' : 'other';

/** `종류[:대상]/까닭`. 없으면 n */
function choice(c: TurnChoice | null): string {
  if (!c) return 'n';
  if (c.kind === 'training') return `training:${c.facts.stat}/${trainingWhy(c)}`;
  if (c.kind === 'press') return `press:${c.stats.join('+')}/${c.why}`;
  // 출주표에 직접 적은 이름일 수 있어 자료의 id(숫자)가 아니면 적지 않는다
  if (c.kind === 'race' && c.why === 'entry')
    return `race:${/^\d+$/.test(c.raceId) ? c.raceId : 'n'}/entry`;
  return `${c.kind}/${c.why}`;
}

export function planDiag({ pick, alt }: Pick<TurnPlan, 'pick' | 'alt'>, turn: number): string {
  // 레이스의 값은 추천에 있으면 추천의 것, 아니면 대안의 것이다
  const race = [pick, alt].find((c) => c?.kind === 'race');
  const needs = race?.why === 'entry' ? null : race?.needs?.[0];
  const fields = {
    turn,
    pick: choice(pick),
    alt: choice(alt),
    more: pick?.more ?? 'n',
    needs: needs ?? 'n',
    row: race?.inRow ?? 'n',
  };
  return `UmaCapture advice ${Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ')}`;
}
