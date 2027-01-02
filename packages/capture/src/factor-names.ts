/** 인자 이름 사전: 화면에서 읽은 인자 이름을 맞춰 볼 이름들. 가져오기와 육성 도우미가 함께 쓴다 */
import { factorKey } from './recognizers/factor.ts';

/** 청·적 인자. 여기에 스킬 이름과 특수 인자, 시나리오 인자, 레이스 이름을 더한다 */
export const BASE_FACTORS: readonly string[] = [
  '스피드',
  '스태미나',
  '파워',
  '근성',
  '지능',
  '잔디',
  '더트',
  '단거리',
  '마일',
  '중거리',
  '장거리',
  '도주',
  '선행',
  '선입',
  '추입',
];
/**
 * 인자 이름 사전: 청·적 인자, 스킬, 특수 인자, 레이스, 시나리오 인자. 시나리오 인자와 게임이 줄여 쓰는 레이스 이름(페브러리 S,
 * 한신 JF)은 효과 데이터(details)에만 있다(D392). 빈칸만 다른 이름(텐노상 (봄))은 넣지 않는다: 같은 이름이 둘이면 애매한 것으로 본다
 */
export const factorNamesOf = (
  skills: readonly { name: string }[],
  catalog: { items: readonly { name: string }[]; raceNames: readonly string[] },
  details: readonly { name: string; kind: string | null; localized: boolean }[] = [],
): string[] => {
  const all = new Set(skills.map((s) => s.name));
  const names = [
    ...BASE_FACTORS,
    // 스킬 인자의 이름은 늘 ○다(효과 데이터에 ◎·×가 없다): 기호를 흐리게 읽어도 하나로 정해진다(D400)
    ...[...all].filter((n) => !/[◎×]$/.test(n) || !all.has(n.replace(/[◎×]$/, '○'))),
    ...catalog.items.map((f) => f.name),
    ...catalog.raceNames,
    ...details.filter((f) => f.kind === 'scenario' && f.localized).map((f) => f.name),
  ];
  const known = new Set(names.map(factorKey));
  const races = details.filter(
    (f) => f.kind === 'race' && f.localized && !known.has(factorKey(f.name)),
  );
  return [...new Set([...names, ...races.map((f) => f.name)])];
};
