/** 카탈로그: characters·cards·supports */
import * as S from '@uma/schema/data';
import type { FileMeta, KrJpOffsetModel } from '@uma/schema/data';
import type { FanGoalsSource } from '../collect/fan-goals';
import { buildCatalog, type CatalogOutput } from '../steps/catalog';
import { addFanGoals } from '../steps/fan-goals';
import { applyOverrides } from '../steps/overrides';
import { GT, UT, kstDay, legacy, optionalSource, source, type BuildContext } from './context';

/** supports.json은 한국 이벤트 스킬을 합친 뒤에 쓴다(emitSupports) */
export function emitCatalog(
  { emit, warnings, overrides }: BuildContext,
  model: KrJpOffsetModel,
  skills: any,
  releases: any,
): { cat: CatalogOutput; catMeta: FileMeta } {
  const catalog = legacy('catalog.json');
  const ko = legacy('ko.json');
  // 인벤 한국 목록 스냅숏(collect kr-presence). 없으면 보충하지 않는다
  const presence = optionalSource('kr-presence.json');
  const cat = buildCatalog({ catalog, ko, skills, releases, model, presence });
  warnings.push(...cat.warnings);
  applyOverrides(overrides, { card: cat.cards, support: cat.supports }, warnings);
  // 미출시로 확인한 카드는 저절로 풀리지 않는다. 한국 목록에 올라오면 알린다
  const listed = new Set<string>([...(presence?.cards ?? []), ...(presence?.supports ?? [])]);
  for (const x of [...cat.cards, ...cat.supports])
    if (x.dates.krUnreleased && listed.has(x.id))
      warnings.push(
        `${x.id}: 한국 미출시로 확인했는데 인벤 한국 목록(${presence.checkedAt})에 있음. 나왔으면 overrides에서 지우세요`,
      );

  const catMeta: FileMeta = {
    sources: [
      { name: `${UT} (일본 DB)`, url: catalog.source, checkedAt: kstDay(catalog.collectedAt) },
      { name: `${GT} 한국어 명칭·출시일`, url: ko.source, checkedAt: kstDay(ko.collectedAt) },
      ...(presence
        ? [
            {
              name: '인벤 이벤트 선택지 검색기 목록(한국 출시 여부)',
              url: presence.source,
              checkedAt: presence.checkedAt,
            },
          ]
        : []),
    ],
    notes: [
      'dates.krDate = 한국 출시일, jpDate = 일본 출시일, krEstimated = 한국 미출시 항목의 격차 모델 예상일',
      ...(cat.presenceFilled.length
        ? [
            `다음 항목은 한국 출시일 원본이 없고 인벤 한국 목록(발표·출시분)에만 있어 krEstimated에 격차 모델 추정일을 넣었다(확정 아님). 공식 날짜가 확인되면 overrides로 krDate를 적는다: ${cat.presenceFilled.join(', ')}`,
          ]
        : []),
    ],
  };
  const goals = source('fan-goals.json') as FanGoalsSource;
  emit('characters.json', S.CharactersFile, {
    schemaVersion: 1,
    meta: {
      ...catMeta,
      sources: [
        ...catMeta.sources,
        { name: `${GT} 육성 목표(팬 수)`, url: goals.source, checkedAt: goals.collectedAt },
      ],
    },
    items: addFanGoals(cat.characters, goals),
  });
  emit('cards.json', S.CardsFile, { schemaVersion: 1, meta: catMeta, items: cat.cards });
  return { cat, catMeta };
}

export function emitSupports(
  { emit }: BuildContext,
  cat: CatalogOutput,
  catMeta: FileMeta,
  notes: string[],
): void {
  emit('supports.json', S.SupportsFile, {
    schemaVersion: 1,
    meta: { ...catMeta, notes: [...(catMeta.notes ?? []), ...notes] },
    items: cat.supports,
  });
}
