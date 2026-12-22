import { defineStore } from '@uma/storage';
import { FactorReroll } from '@uma/schema/factors';

/** 재획득 묶음(FAC-11, 키 = 묶음 id). 육성 한 번 = 레코드 하나 */
export const rerollsStore = defineStore<FactorReroll>({
  kind: 'keyed',
  name: 'factors.rerolls',
  version: 1,
  schema: FactorReroll,
});
