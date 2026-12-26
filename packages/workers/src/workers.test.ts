import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createWorkerClient } from './client.ts';
import { exposeWorker, type Handlers } from './expose.ts';
import { createPool, pool, disposePool } from './pool.ts';
import { WorkerError, type WorkerLike } from './protocol.ts';
import { createTemplateLoader, type BinCache } from './templates.ts';

/** 같은 스레드에서 메시지를 비동기로 주고받는 가짜 Worker */
function fakeWorker(handlers: Handlers) {
  const toMain = new Set<(e: { data: unknown }) => void>();
  const toWorker = new Set<(e: { data: unknown }) => void>();
  let alive = true;
  const deliver = (set: Set<(e: { data: unknown }) => void>, data: unknown) =>
    setTimeout(() => alive && set.forEach((fn) => fn({ data: structuredClone(data) })), 0);
  exposeWorker(handlers, {
    postMessage: (m) => deliver(toMain, m),
    addEventListener: (_t, fn) => toWorker.add(fn),
  });
  const w: WorkerLike & { alive: () => boolean } = {
    postMessage: (m) => deliver(toWorker, m),
    addEventListener: ((t: string, fn: (e: { data: unknown }) => void) => {
      if (t === 'message') toMain.add(fn);
    }) as WorkerLike['addEventListener'],
    terminate: () => {
      alive = false;
    },
    alive: () => alive,
  };
  return w;
}

type Api = {
  add(a: { x: number; y: number }): number;
  slow(a: { steps: number }): string;
  stuck(a: object): never;
  fail(a: object): never;
};

const handlers: Handlers = {
  add: ({ x, y }: { x: number; y: number }) => x + y,
  slow: async ({ steps }: { steps: number }, ctx) => {
    for (let i = 0; i < steps; i++) {
      ctx.progress({ i });
      await new Promise((r) => setTimeout(r, 2));
      if (ctx.signal.aborted) throw Object.assign(new Error('stop'), { name: 'AbortError' });
    }
    return 'done';
  },
  stuck: () => new Promise(() => undefined),
  fail: () => {
    throw Object.assign(new Error('bad'), { code: 'templates-unavailable' });
  },
};

describe('createWorkerClient', () => {
  it('결과·진행률·오류 코드를 요청 id로 나눠 받는다', async () => {
    const c = createWorkerClient<Api>(() => fakeWorker(handlers));
    const prog: unknown[] = [];
    const [a, b] = await Promise.all([
      c.call('add', { x: 1, y: 2 }),
      c.call('slow', { steps: 3 }, { onProgress: (d) => prog.push(d) }),
    ]);
    expect([a, b]).toEqual([3, 'done']);
    expect(prog).toEqual([{ i: 0 }, { i: 1 }, { i: 2 }]);
    await expect(c.call('fail', {})).rejects.toMatchObject({ code: 'templates-unavailable' });
    await expect(c.call('nope' as 'add', { x: 0, y: 0 })).rejects.toMatchObject({
      code: 'unknown-method',
    });
    expect(c.pending).toBe(0);
  });

  it('취소하면 바로 aborted로 끝나고 Worker는 계속 쓴다', async () => {
    let made = 0;
    const c = createWorkerClient<Api>(() => (made++, fakeWorker(handlers)));
    const ac = new AbortController();
    const p = c.call('slow', { steps: 100 }, { signal: ac.signal });
    setTimeout(() => ac.abort(), 10);
    await expect(p).rejects.toBeInstanceOf(WorkerError);
    await expect(p).rejects.toMatchObject({ code: 'aborted' });
    expect(await c.call('add', { x: 2, y: 2 })).toBe(4);
    expect(made).toBe(1);
  });

  it('보내지 못한 요청은 그 요청만 실패하고, 나중에 취소해도 Worker를 끝내지 않는다(D314)', async () => {
    vi.useFakeTimers();
    try {
      const w = fakeWorker(handlers);
      const c = createWorkerClient<Api>(() => w, { hardCancelMs: 100 });
      const send = w.postMessage;
      w.postMessage = (m: unknown) => {
        structuredClone(m);
        send(m as never);
      };
      const ac = new AbortController();
      // 함수는 복제할 수 없다(DataCloneError)
      const bad = { x: () => 1, y: 2 } as unknown as { x: number; y: number };
      await expect(c.call('add', bad, { signal: ac.signal })).rejects.toMatchObject({
        name: 'DataCloneError',
      });
      expect(c.pending).toBe(0);
      ac.abort();
      await vi.advanceTimersByTimeAsync(300);
      expect(w.alive()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('취소에 응답하지 않으면 강제 종료하고 다음 요청에서 새로 만든다', async () => {
    vi.useFakeTimers();
    const made: ReturnType<typeof fakeWorker>[] = [];
    const c = createWorkerClient<Api>(
      () => {
        const w = fakeWorker(handlers);
        made.push(w);
        return w;
      },
      { hardCancelMs: 100 },
    );
    const ac = new AbortController();
    const p = c.call('stuck', {}, { signal: ac.signal });
    p.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(5);
    ac.abort();
    await vi.advanceTimersByTimeAsync(150);
    expect(made[0]!.alive()).toBe(false);
    vi.useRealTimers();
    expect(await c.call('add', { x: 1, y: 1 })).toBe(2);
    expect(made.length).toBe(2);
  });
});

describe('pool', () => {
  it('쉬는 Worker를 재사용하고 size까지만 만든다', async () => {
    const p = createPool<Api>(() => fakeWorker(handlers), 2);
    await p.call('add', { x: 1, y: 1 });
    await p.call('add', { x: 1, y: 1 });
    expect(p.created).toBe(1);
    await Promise.all([1, 2, 3].map(() => p.call('slow', { steps: 2 })));
    expect(p.created).toBe(2);
    p.terminate();
  });
  it('이름이 같으면 같은 풀', () => {
    const a = pool<Api>('t', () => fakeWorker(handlers));
    expect(pool<Api>('t', () => fakeWorker(handlers))).toBe(a);
    disposePool('t');
    expect(pool<Api>('t', () => fakeWorker(handlers))).not.toBe(a);
    disposePool('t');
  });
});

describe('createTemplateLoader', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/vision');
  const files: Record<string, Buffer> = {
    'vision/orb-supports.json': fs.readFileSync(path.join(dir, 'orb-supports.json')),
    'vision/orb-supports.bin': fs.readFileSync(path.join(dir, 'orb-supports.bin')),
  };
  function server() {
    const hits: string[] = [];
    const f = (async (url: string) => {
      const rel = String(url).replace('http://app/assets/', '');
      hits.push(rel);
      const b = files[rel];
      if (!b) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(b));
    }) as unknown as typeof fetch;
    return { hits, f };
  }
  function memoryCache(): BinCache & { store: Map<string, ArrayBuffer> } {
    const store = new Map<string, ArrayBuffer>();
    return {
      store,
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => void store.set(k, v),
      prune: async (prefix, keep) => {
        for (const k of [...store.keys()]) if (k.startsWith(prefix) && k !== keep) store.delete(k);
      },
    };
  }

  it('두 번째부터는 .bin을 다시 받지 않는다(메모리 → 영구 캐시)', async () => {
    const s = server();
    const cache = memoryCache();
    const l1 = createTemplateLoader({ assetBase: 'http://app/assets', fetch: s.f, cache });
    const a = await l1.load('supports');
    expect(a.downloaded).toBe(true);
    expect(a.templates.length).toBeGreaterThan(300);
    // 같은 Worker: 메모리. 이번 요청에서 받은 것이 아니다(D315). 색인이 다시 만들어지지 않게 같은 배열이다
    const again = await l1.load('supports');
    expect(again.templates).toBe(a.templates);
    expect(again.downloaded).toBe(false);
    // 앱 재시작(새 로더): 메타만 받고 .bin은 캐시
    const l2 = createTemplateLoader({ assetBase: 'http://app/assets', fetch: s.f, cache });
    const b = await l2.load('supports');
    expect(b.downloaded).toBe(false);
    expect(s.hits.filter((h) => h.endsWith('.bin'))).toHaveLength(1);
    expect(b.templates[0]!.descriptors).toEqual(a.templates[0]!.descriptors);
  });

  it('템플릿이 바뀌면(sha) 새로 받고 옛 캐시는 지운다', async () => {
    const s = server();
    const cache = memoryCache();
    cache.store.set('supports-old', new ArrayBuffer(8));
    await createTemplateLoader({ assetBase: 'http://app/assets', fetch: s.f, cache }).load(
      'supports',
    );
    expect([...cache.store.keys()]).toEqual([
      `supports-${createHash('sha256').update(files['vision/orb-supports.bin']!).digest('hex')}`,
    ]);
  });

  it('없으면 templates-unavailable, 실패는 기억하지 않는다', async () => {
    const s = server();
    const l = createTemplateLoader({ assetBase: 'http://app/assets', fetch: s.f, cache: null });
    await expect(l.load('cards')).rejects.toMatchObject({ code: 'templates-unavailable' });
    await expect(l.load('cards')).rejects.toMatchObject({ code: 'templates-unavailable' });
    expect(s.hits.filter((h) => h.includes('cards'))).toHaveLength(2);
  });
});
