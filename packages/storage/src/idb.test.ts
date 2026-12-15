import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Entry } from './backend.ts';
import { createIdbBackend } from './idb.ts';

let n = 0;
const fresh = () => createIdbBackend(`uma-idb-test-${++n}`);

describe('IndexedDB 백엔드 원자성', () => {
  it('잘못된 키가 섞인 교체는 아무것도 바꾸지 않는다(I3 재현)', async () => {
    const db = await fresh();
    await db.replaceAll(
      's',
      [
        ['a', 1],
        ['b', 2],
      ],
      1,
    );
    const bad = [
      ['ok', 3],
      [null, 4],
    ] as unknown as Entry[];
    await expect(db.replaceAll('s', bad, 1)).rejects.toThrow('키');
    expect(await db.entries('s')).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('put이 동기 예외(복제할 수 없는 값)를 던지면 앞선 삭제까지 되돌린다', async () => {
    const db = await fresh();
    await db.replaceAll('s', [['a', 1]], 1);
    await expect(
      db.replaceAll(
        's',
        [
          ['ok', 2],
          ['fn', () => 0],
        ],
        1,
      ),
    ).rejects.toThrow();
    expect(await db.entries('s')).toEqual([['a', 1]]);
  });

  it('replaceMany는 여러 store를 한 번에: 하나라도 실패하면 모두 그대로', async () => {
    const db = await fresh();
    await db.replaceMany([
      { store: 'x', entries: [['1', 'x1']], version: 1 },
      { store: 'y', entries: [['1', 'y1']], version: 1 },
    ]);
    await expect(
      db.replaceMany([
        { store: 'x', entries: [['2', 'x2']], version: 2 },
        { store: 'y', entries: [['2', () => 0]], version: 2 },
      ]),
    ).rejects.toThrow();
    expect(await db.entries('x')).toEqual([['1', 'x1']]);
    expect(await db.entries('y')).toEqual([['1', 'y1']]);
    expect(await db.getVersion('x')).toBe(1);
  });

  it('마이그레이션 변환이 중간에 실패하면 지운 키까지 되돌린다', async () => {
    const db = await fresh();
    await db.replaceAll(
      's',
      [
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ],
      1,
    );
    let calls = 0;
    await expect(
      db.migrate(
        's',
        ([k, v]) => {
          if (++calls === 2) throw new Error('변환 실패');
          return [`new-${k}`, v];
        },
        2,
        1,
      ),
    ).rejects.toThrow('변환 실패');
    expect(await db.entries('s')).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
    expect(await db.getVersion('s')).toBe(1);
  });
});
