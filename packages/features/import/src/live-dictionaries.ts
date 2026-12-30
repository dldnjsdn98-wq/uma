/** 실시간 인식이 OCR 결과를 맞춰 볼 이름 사전(인자 이름, SSR 서포트 이름·칭호) */
import { factorKey, type SupportName } from '@uma/capture';
import { createDataClient, fetchFromBaseUrl } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { catalog, loadCatalog } from './catalog.ts';

/** 청·적 인자. 여기에 스킬 이름과 특수 인자, 시나리오 인자, 레이스 이름을 더한다 */
const BASE_FACTORS = [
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
let dictionary: Promise<string[]> | null = null;
/** 도감을 못 읽으면 기본 인자만(다음에 다시 시도) */
export function factorDictionary(): Promise<string[]> {
  dictionary ??= (async () => {
    const client = createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
    const [skills, catalog, details] = await Promise.all([
      client.load('skillIndex'),
      client.load('factorCatalog'),
      client.load('factorDetails'),
    ]);
    return factorNamesOf(skills.items, catalog, details.items);
  })().catch(() => {
    dictionary = null;
    return BASE_FACTORS;
  });
  return dictionary;
}

/**
 * 서포트 상세 카드명 OCR 교차 확인(CAP-04)용 SSR 이름·칭호. 한국어 칭호가 없는(일본어뿐인) 카드는 칭호 없이.
 * 도감을 못 읽으면 빈 목록(그림 대조 + 돌파만).
 */
export async function supportNameList(): Promise<SupportName[]> {
  await loadCatalog();
  const view = catalog.value?.view;
  if (!view) return [];
  return view.supports
    .filter((s) => s.rarity === 3)
    .map((s) => ({
      id: s.id,
      name: s.display.name,
      title: /[가-힣]/.test(s.display.title) ? s.display.title : null,
    }));
}
