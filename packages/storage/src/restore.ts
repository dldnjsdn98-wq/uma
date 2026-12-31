import { createLogger } from '@uma/core';
import type { StoreDefinition } from '@uma/schema';
import { assertEntryKeys, SINGLE_KEY, type Entry } from './backend.ts';
import { migrateValue, StoreVersionError } from './define.ts';

const log = createLogger('storage');

export interface StoreDump {
  version: number;
  entries: [string, unknown][];
}

/** 검증을 마친 복원 내용(prepareRestore 결과) */
export interface PreparedRestore {
  readonly def: StoreDefinition<unknown>;
  readonly entries: readonly Entry[];
  /** 형식이 맞지 않아 건너뛴 항목 수(keyed store만. single store는 형식이 틀리면 거부) */
  readonly skipped: number;
}

/** 덤프의 모양·버전·키를 검사한다. 하나라도 틀리면 예외(store 전체를 거부). */
function assertDump(def: StoreDefinition<unknown>, dump: StoreDump): void {
  if (!dump || !Array.isArray(dump.entries) || !Number.isInteger(dump.version) || dump.version < 1)
    throw new Error(`"${def.name}" 백업 형식이 잘못됐습니다`);
  if (dump.version > def.version) throw new StoreVersionError(def.name, dump.version, def.version);
  // 키 검사: 문자열, 중복 없음, single store는 SINGLE_KEY 하나만
  assertEntryKeys(def.name, dump.entries as Entry[]);
  const seen = new Set<string>();
  for (const [k] of dump.entries) {
    if (seen.has(k)) throw new Error(`백업의 "${def.name}"에 같은 키 "${k}"가 두 번 있습니다`);
    seen.add(k);
    if (def.kind === 'single' ? k !== SINGLE_KEY : k === '')
      throw new Error(`백업의 "${def.name}" 항목 키가 잘못됐습니다`);
  }
}

/** 덤프를 지금 버전으로 올리고 값마다 검증한다(저장소를 건드리지 않는다). 형식이 틀리면 예외. */
export function prepareDump(def: StoreDefinition<unknown>, dump: StoreDump): PreparedRestore {
  assertDump(def, dump);
  const entries: Entry[] = [];
  let skipped = 0;
  for (const [k, raw] of dump.entries) {
    let migrated: unknown;
    try {
      migrated = migrateValue(def, raw, dump.version);
    } catch (e) {
      if (e instanceof StoreVersionError) throw e;
      migrated = undefined;
    }
    const r = def.schema.safeParse(migrated);
    if (r.success) {
      entries.push([k, r.data]);
      continue;
    }
    // single store는 값 하나가 전부라 거부한다. keyed store는 그 항목만 건너뛴다
    if (def.kind === 'single')
      throw new Error(`백업의 "${def.name}" 값 형식이 맞지 않습니다: ${r.error.message}`);
    skipped += 1;
  }
  if (skipped) log.warn(`백업의 "${def.name}" 항목 ${skipped}개가 형식이 맞지 않아 건너뜁니다`);
  return { def, entries, skipped };
}
