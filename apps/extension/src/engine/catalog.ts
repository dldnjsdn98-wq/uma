import type { FactorCatalogFile } from '@uma/schema/data';
import catalogJson from '@uma/data/generated/factor-catalog.json';
import { createClassifier } from './classify.ts';

/** T01 인자 분류 사전을 빌드 때 묶는다(확장은 네트워크로 데이터를 받지 않는다). */
export const factorCatalog = catalogJson as FactorCatalogFile;
export const classifyFactor = createClassifier(factorCatalog);
