/** 실시간 인식이 OCR 결과를 맞춰 볼 이름 사전(인자 이름, SSR 서포트 이름·칭호) */
import { BASE_FACTORS, factorNamesOf, type SupportName } from '@uma/capture';
import { createDataClient, fetchFromBaseUrl } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { catalog, loadCatalog } from './catalog.ts';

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
    return [...BASE_FACTORS];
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
