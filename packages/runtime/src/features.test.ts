import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { FeatureModule } from '@uma/schema';
import type { Platform } from '@uma/platform';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';
import { initRuntime, resetRuntime } from './context.ts';
import {
  backupSlices,
  features,
  isAvailable,
  startFeatures,
  validateFeatures,
} from './features.ts';
import { intents } from './intents.ts';
import { persisted } from './store-signal.ts';

const Page = () => null;
const base = (over: Partial<FeatureModule>): FeatureModule => ({
  id: 'alpha',
  title: '알파',
  icon: 'star',
  order: 1,
  route: '/alpha',
  Page,
  ...over,
});

/** node 환경용 최소 플랫폼(알림만 가능) */
const platform = { kind: 'web', has: (c: string) => c === 'notifications' } as unknown as Platform;

describe('validateFeatures', () => {
  it('id·route·store 중복과 남의 intent 받기를 잡는다', () => {
    const s = defineStore({ name: 'alpha', version: 1, schema: z.number(), defaults: () => 0 });
    const problems = validateFeatures([
      base({ storage: [s] }),
      base({ id: 'alpha', route: '/alpha', storage: [s] }),
      base({ id: 'beta', route: '/b', intents: { 'goal.setActive': () => {} } }),
    ]);
    expect(problems.join('\n')).toMatch(/기능 id 중복/);
    expect(problems.join('\n')).toMatch(/route 중복/);
    expect(problems.join('\n')).toMatch(/같이 정의/);
    expect(problems.join('\n')).toMatch(/다른 기능의 intent/);
  });
  it('store 이름은 기능 id로 시작해야 한다', () => {
    const s = defineStore({ name: 'other', version: 1, schema: z.number(), defaults: () => 0 });
    expect(validateFeatures([base({ storage: [s] })])[0]).toMatch(/기능 id로 시작/);
  });
});

describe('isAvailable', () => {
  it('requires를 모두 채워야 한다', () => {
    expect(isAvailable(base({ requires: ['screenCapture'] }), platform)).toBe(false);
    expect(isAvailable(base({ requires: ['notifications'] }), platform)).toBe(true);
    expect(isAvailable(base({}), platform)).toBe(true);
  });
});

describe('startFeatures', () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    resetRuntime();
  });

  it('store 등록 → intent 등록 → setup, 화면 없는 기능의 store도 등록', async () => {
    const counter = defineStore({
      name: 'alpha',
      version: 1,
      schema: z.number(),
      defaults: () => 7,
    });
    const capStore = defineStore({
      name: 'cap',
      version: 1,
      schema: z.number(),
      defaults: () => 0,
    });
    const storage = createStorage(createMemoryBackend());
    initRuntime({ storage, platform });
    const value = persisted(counter); // 등록 전에 만들어도 등록되면 읽는다
    let setupCalled = 0;
    const r = await startFeatures([
      base({
        storage: [counter],
        intents: { 'alpha.ping': () => 'pong' } as never,
        setup: () => {
          setupCalled++;
        },
        backup: {
          id: 'alpha',
          title: '알파',
          version: 1,
          export: async () => ({ version: 1, data: 1 }),
          import: async () => {},
        },
      }),
      base({
        id: 'cap',
        route: '/cap',
        requires: ['screenCapture'],
        storage: [capStore],
        setup: () => void setupCalled++,
      }),
    ]);
    stop = r.stop;
    expect(r.failed).toEqual([]);
    expect(storage.isRegistered('cap')).toBe(true);
    expect(setupCalled).toBe(1);
    expect(await intents.send('alpha.ping' as never, undefined as never)).toBe('pong');
    expect(features.value.map((m) => m.id)).toEqual(['alpha', 'cap']);
    expect(backupSlices().map((s) => s.id)).toEqual(['alpha']);

    await storage.single(counter).set(42);
    await new Promise((res) => setTimeout(res, 0));
    expect(value.value.value).toBe(42);
    expect(value.loaded.value).toBe(true);
  });
});

describe('startFeatures 실패 처리', () => {
  afterEach(() => resetRuntime());
  it('intent 등록이 실패해도 시작을 멈추지 않고 failed로 알린다', async () => {
    initRuntime({ storage: createStorage(createMemoryBackend()), platform });
    const off = intents.register('other', { 'beta.x': () => 0 } as never); // 이미 다른 쪽이 받고 있음
    const r = await startFeatures([
      base({ id: 'alpha', route: '/a' }),
      base({ id: 'beta', route: '/b', intents: { 'beta.x': () => 2 } as never }),
    ]);
    expect(r.failed.map((f) => f.id)).toEqual(['beta']);
    expect(features.value.map((m) => m.id)).toEqual(['alpha']);
    r.stop();
    off();
  });
});
