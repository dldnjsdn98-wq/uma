import type { ZodType } from 'zod';

/**
 * 저장 계약. 구현과 헬퍼(defineStore, storeBackupSlice, collectBackup)는 `@uma/storage`에 있다.
 * FeatureModule이 참조해야 해서 타입만 여기 둔다.
 */

/** 이전 버전 값 하나를 다음 버전 값으로 바꾸는 순수 함수(동기). */
export type Migration = (previous: unknown) => unknown;

interface StoreDefinitionBase<T> {
  /** 전역 유일 이름. 기능 id로 시작한다: 'collection', 'factors.individuals' */
  name: string;
  /** 현재 형식 버전(1부터). 형식을 바꾸면 올리고 migrations[새 버전]을 넣는다. */
  version: number;
  /** 현재 버전 형식. 읽고 쓸 때 검증한다. */
  schema: ZodType<T>;
  /**
   * 버전 업그레이드 체인. 키는 "도착 버전"이다.
   * { 2: v1→v2, 3: v2→v3 } — 저장된 값이 v1이면 2, 3을 차례로 적용한다.
   */
  migrations?: Readonly<Record<number, Migration>>;
}

/** 값 하나만 저장하는 store(설정, 보유 목록 등). */
export interface SingleStoreDefinition<T> extends StoreDefinitionBase<T> {
  kind: 'single';
  /** 저장된 값이 없을 때 쓸 기본값. */
  defaults: () => T;
}

/** id별로 여러 값을 저장하는 store(인자 개체, 스크린샷 등). */
export interface KeyedStoreDefinition<T> extends StoreDefinitionBase<T> {
  kind: 'keyed';
}

export type StoreDefinition<T = unknown> = SingleStoreDefinition<T> | KeyedStoreDefinition<T>;

// ─── 백업 ───────────────────────────────────────────────

/** 백업 안의 사진·파일 하나. ZIP의 media/<sliceId>/<path>에 들어간다. */
export interface BackupMedia {
  path: string;
  blob: Blob;
}

/** 기능 하나가 백업에 넣는 내용. data는 JSON으로 직렬화할 수 있어야 한다. */
export interface BackupPayload {
  version: number;
  data: unknown;
  media?: BackupMedia[];
}

export interface BackupSlice {
  /** 보통 기능 id. ZIP 안의 data/<id>.json 이름이 된다. */
  id: string;
  /** 부분 내보내기·가져오기 선택지에 보일 이름. */
  title: string;
  /** 이 slice 형식의 버전. */
  version: number;
  /** 지금 데이터를 꺼낸다. */
  export(): Promise<BackupPayload>;
  /**
   * (선택) 바꾸지 않고 검증만 한다. restoreBackup은 모든 slice의 validate를 먼저 부르고,
   * 하나라도 실패하면 어떤 slice도 import하지 않는다. 없으면 import 안에서 검증해야 한다.
   */
  validate?(payload: BackupPayload): void | Promise<void>;
  /**
   * 백업 내용으로 이 기능의 데이터를 교체한다.
   * payload.version이 지금보다 낮으면 스스로 올려서 받아야 한다. 높으면 거부한다.
   */
  import(payload: BackupPayload): Promise<void>;
}
