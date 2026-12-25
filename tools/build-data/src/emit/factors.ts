/** 상성·인자: affinity, factor-catalog, factor-details */
import * as S from '@uma/schema/data';
import { buildAffinity, buildFactorCatalog, buildFactorDetails } from '../steps/misc';
import { GT, legacy, type BuildContext } from './context';

export function emitFactors({ emit }: BuildContext, unreleased: ReadonlySet<string>): void {
  const aff = legacy('affinity.json');
  emit('affinity.json', S.AffinityFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ name: `${GT} 상성(한국 서버)`, url: aff.source, checkedAt: aff.checkedAt }],
    },
    items: buildAffinity(aff),
  });
  const fcat = legacy('factor-catalog.json');
  const fc = buildFactorCatalog(fcat);
  emit('factor-catalog.json', S.FactorCatalogFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ name: '인벤·GameTora·gacha-data 인자 분류', checkedAt: fcat.checkedAt }],
      notes: fc.notes,
    },
    items: fc.items,
    raceNames: fc.raceNames,
    specialFactorCounts: fc.specialFactorCounts,
  });
  const fdet = legacy('factor-details.json');
  emit('factor-details.json', S.FactorDetailsFile, {
    schemaVersion: 1,
    meta: {
      sources: [{ name: `${GT} 인자 효과`, url: fdet.source, checkedAt: fdet.checkedAt }],
      notes: [...(fdet.notes ?? [])],
    },
    items: buildFactorDetails(fdet, unreleased),
  });
}
