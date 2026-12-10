import { signal, type ReadonlySignal } from '@preact/signals';
import { createLogger } from '@uma/core';
import type { BackupSlice, FeatureModule, StoreDefinition } from '@uma/schema';
import type { Platform } from '@uma/platform';
import { getPlatform, getStorage } from './context.ts';
import { intents } from './intents.ts';

const log = createLogger('features');

const ID = /^_?[a-z][a-z0-9-]*$/;

/** 등록표 검사: id·route 중복, 형식. 문제 목록을 돌려준다(빈 배열이면 통과). */
export function validateFeatures(modules: readonly FeatureModule[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const routes = new Set<string>();
  const stores = new Map<string, string>();
  for (const m of modules) {
    if (!ID.test(m.id)) problems.push(`기능 id 형식 오류: "${m.id}"`);
    if (ids.has(m.id)) problems.push(`기능 id 중복: "${m.id}"`);
    ids.add(m.id);
    if (!m.route.startsWith('/'))
      problems.push(`"${m.id}" route는 /로 시작해야 합니다: "${m.route}"`);
    if (routes.has(m.route)) problems.push(`route 중복: "${m.route}"`);
    routes.add(m.route);
    for (const s of m.storage ?? []) {
      const owner = stores.get(s.name);
      if (owner) problems.push(`store "${s.name}"를 "${owner}"와 "${m.id}"가 같이 정의했습니다`);
      stores.set(s.name, m.id);
      const base = s.name.split('.')[0];
      if (base !== m.id.replace(/^_/, '') && base !== m.id)
        problems.push(`"${m.id}"의 store 이름 "${s.name}"는 기능 id로 시작해야 합니다`);
    }
    if (m.backup && m.backup.id !== m.id)
      problems.push(`"${m.id}"의 backup.id는 기능 id와 같아야 합니다`);
    for (const name of Object.keys(m.intents ?? {})) {
      const prefix = name.split('.')[0];
      if (prefix !== m.id && prefix !== camel(m.id))
        problems.push(`"${m.id}"가 다른 기능의 intent "${name}"를 받으려 합니다`);
    }
  }
  return problems;
}

const camel = (id: string) => id.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** 플랫폼에서 쓸 수 있는 기능인지(requires 검사) */
export function isAvailable(m: FeatureModule, platform: Pick<Platform, 'has'>): boolean {
  return (m.requires ?? []).every((c) => platform.has(c));
}

const registered = signal<readonly FeatureModule[]>([]);
/** 시작한 기능 전체(메뉴는 셸이 이것을 걸러 만든다) */
export const features: ReadonlySignal<readonly FeatureModule[]> = registered;

export interface StartResult {
  /** 실패한 기능 id와 오류 */
  failed: { id: string; error: unknown }[];
  stop: () => void;
}

/**
 * 기능을 시작한다: store 등록·마이그레이션 → intent 등록 → setup.
 * store는 플랫폼과 관계없이 모두 등록한다(백업을 PC↔웹·폰으로 옮길 수 있게).
 * intent·setup은 이 플랫폼에서 쓸 수 있는 기능만.
 * initRuntime 뒤에 부른다.
 */
export async function startFeatures(modules: readonly FeatureModule[]): Promise<StartResult> {
  const problems = validateFeatures(modules);
  if (problems.length) throw new Error(`기능 등록표 오류:\n- ${problems.join('\n- ')}`);

  const storage = getStorage();
  const platform = getPlatform();
  const failed: StartResult['failed'] = [];
  const cleanups: (() => void)[] = [];
  const started: FeatureModule[] = [];

  for (const m of [...modules].sort((a, b) => a.order - b.order)) {
    try {
      await storage.register((m.storage ?? []) as StoreDefinition<unknown>[]);
    } catch (error) {
      log.error(`"${m.id}" 저장소 준비 실패`, error);
      failed.push({ id: m.id, error });
      continue;
    }
    if (isAvailable(m, platform)) {
      if (m.intents) {
        try {
          cleanups.push(intents.register(m.id, m.intents));
        } catch (error) {
          log.error(`"${m.id}" intent 등록 실패`, error);
          failed.push({ id: m.id, error });
          continue;
        }
      }
      if (m.setup) {
        try {
          const off = await m.setup();
          if (typeof off === 'function') cleanups.push(off);
        } catch (error) {
          log.error(`"${m.id}" setup 실패`, error);
          failed.push({ id: m.id, error });
        }
      }
    }
    started.push(m);
  }
  registered.value = started;
  return {
    failed,
    stop: () => {
      for (const c of cleanups.reverse()) c();
      registered.value = [];
    },
  };
}

/** 백업 slice 목록(T02 백업 화면이 쓴다). 시작한 기능 순서대로. */
export function backupSlices(): BackupSlice[] {
  return registered.value.flatMap((m) => (m.backup ? [m.backup] : []));
}
