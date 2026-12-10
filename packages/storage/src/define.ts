import type {
  KeyedStoreDefinition,
  Migration,
  SingleStoreDefinition,
  StoreDefinition,
} from '@uma/schema';

export type { KeyedStoreDefinition, Migration, SingleStoreDefinition, StoreDefinition };

const NAME = /^_?[a-z][a-z0-9-]*(\.[a-z][a-zA-Z0-9-]*)*$/;

function check(def: StoreDefinition<unknown>): void {
  if (!NAME.test(def.name)) throw new Error(`store 이름 형식이 잘못됐습니다: "${def.name}"`);
  if (!Number.isInteger(def.version) || def.version < 1)
    throw new Error(`store "${def.name}"의 version은 1 이상의 정수여야 합니다`);
  for (let v = 2; v <= def.version; v++) {
    if (!def.migrations?.[v])
      throw new Error(`store "${def.name}"에 v${v - 1}→v${v} 마이그레이션이 없습니다`);
  }
}

/** 값 하나를 저장하는 store를 정의한다. */
export function defineStore<T>(
  def: Omit<SingleStoreDefinition<T>, 'kind'> & { kind?: 'single' },
): SingleStoreDefinition<T>;
/** id별로 여러 값을 저장하는 store를 정의한다. */
export function defineStore<T>(def: KeyedStoreDefinition<T>): KeyedStoreDefinition<T>;
export function defineStore<T>(
  def: (Omit<SingleStoreDefinition<T>, 'kind'> & { kind?: 'single' }) | KeyedStoreDefinition<T>,
): StoreDefinition<T> {
  const full = (def.kind === 'keyed' ? def : { ...def, kind: 'single' }) as StoreDefinition<T>;
  check(full as StoreDefinition<unknown>);
  return full;
}

export class StoreVersionError extends Error {
  constructor(
    readonly store: string,
    readonly stored: number,
    readonly current: number,
  ) {
    super(
      `store "${store}"의 저장 버전(v${stored})이 앱이 아는 버전(v${current})보다 높습니다. 앱을 업데이트하세요.`,
    );
    this.name = 'StoreVersionError';
  }
}

/** 값 하나를 from 버전에서 def.version까지 올린다(순수 함수). */
export function migrateValue(def: StoreDefinition<unknown>, value: unknown, from: number): unknown {
  if (from > def.version) throw new StoreVersionError(def.name, from, def.version);
  let v = value;
  for (let target = from + 1; target <= def.version; target++) {
    const step = def.migrations?.[target];
    if (!step)
      throw new Error(`store "${def.name}"에 v${target - 1}→v${target} 마이그레이션이 없습니다`);
    v = step(v);
  }
  return v;
}
