/**
 * 인벤을 다시 받아도 저장소의 이벤트를 지우지 않는다. 인벤이 이벤트를 뺀 적이 있어(2026-12-24) 새 주인만 더한다.
 * 캐시가 없는 환경에서도 같아야 하므로 매번 빈 캐시에서 시작한다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayKst } from '@uma/data/server-date';
import { collectInvenEvents } from '../src/collect/inven/index';
import { lostItems, ownerChanges } from '../src/collect/inven/merge';
import { normalizeEvents } from '../src/collect/inven/normalize';
import type { KrOwnerEvents } from '../src/collect/inven/types';

const choice = (word: string, ...lines: string[]) =>
  `<div class="word">${word}</div><div class="reward">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
const ev = (name: string, ...content: string[]) => ({ name, content });
const NONE = '(선택지 없음)';

const owner = (
  prefix: 'c' | 's' | 'g',
  ownerId: string,
  events: ReturnType<typeof ev>[],
): KrOwnerEvents => ({
  ownerId,
  invenName: `주인 ${ownerId}`,
  invenType: prefix === 's' ? 1 : null,
  commonEventIds: [],
  events: normalizeEvents(events, prefix, ownerId),
});

const KEEP = [
  ev('고르는 것', choice('A', '스피드+5', '체력-5')),
  ev('그냥 생김', choice(NONE, '파워+5')),
];
const COMMON = ev('새해 다짐', choice('힘차게', '스피드+10'));

let dir: string;
let requests: string[];
const read = (kind: string) => fs.readFileSync(path.join(dir, 'src', `${kind}.json`), 'utf8');
const itemsOf = (kind: string): KrOwnerEvents[] => JSON.parse(read(kind)).items;

/** 인벤 응답 흉내: 목록의 서포트 code와 상세 */
function serve(list: { chara: string[]; support: string[] }, detail: Record<string, unknown>) {
  const li = (codes: string[]) =>
    codes.map((c) => `<li data-code="${c}" data-type="1" title="주인 ${c}"></li>`).join('');
  const html = `<dl class="umamusume-list">${li(list.chara)}</dl><dl class="support-card-list">${li(list.support)}</dl>`;
  vi.stubGlobal('fetch', async (_url: string, init: { body?: string }) => {
    const q = new URLSearchParams(init.body ?? '');
    requests.push(q.get('code') ?? q.get('keyword') ?? '목록');
    return init.body ? Response.json(detail[q.get('code') ?? ''] ?? []) : new Response(html);
  });
}
const collect = (opts = {}) =>
  collectInvenEvents({
    baseDir: path.join(dir, 'src'),
    outDir: path.join(dir, 'src'),
    cacheDir: path.join(dir, 'cache'),
    ...opts,
  });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inven-keep-'));
  requests = [];
  fs.mkdirSync(path.join(dir, 'src'));
  const write = (kind: string, items: KrOwnerEvents[]) =>
    fs.writeFileSync(
      path.join(dir, 'src', `${kind}.json`),
      JSON.stringify({ source: { checkedAt: '2026-12-01' }, items }),
    );
  write('chara', [owner('c', '100101', KEEP)]);
  write('support', [owner('s', '30001', KEEP)]);
  write('common', [owner('g', '0', [COMMON])]);
  // 요청 간격(1.1초)을 기다리지 않는다
  vi.stubGlobal('setTimeout', (fn: () => void) => queueMicrotask(fn));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true });
});

describe('인벤 다시 받기', () => {
  it('새 주인만 받아 더하고, 줄어든 있던 주인은 그대로 둔다', async () => {
    const before = [itemsOf('chara')[0], itemsOf('support')[0], read('common')];
    serve(
      { chara: ['100101', '108101'], support: ['30270', '30001'] },
      {
        // 있던 주인은 인벤에서 이벤트가 하나 빠졌다
        30001: [KEEP[0]],
        30270: [ev('① 새 카드', choice('B', '지능+5'))],
        108101: [COMMON, ev('새 육성마', choice('C', '근성+5'))],
      },
    );
    await collect();
    expect(requests).toEqual(['목록', '108101', '30270']);
    expect([itemsOf('chara')[0], itemsOf('support')[0], read('common')]).toEqual(before);
    expect(itemsOf('support').map((o) => [o.ownerId, o.events.map((e) => e.nameKo)])).toEqual([
      ['30001', ['고르는 것', '그냥 생김']],
      ['30270', ['새 카드']],
    ]);
    // 다시 확인하지 않은 주인의 확인일은 그대로다
    expect(JSON.parse(read('support')).source.checkedAt).toBe('2026-12-01');
    expect(itemsOf('support').map((o) => o.checkedAt)).toEqual([undefined, todayKst()]);
    // 공통 이벤트는 저장소의 것으로 가려낸다
    const added = itemsOf('chara')[1]!;
    expect(added.events.map((e) => e.nameKo)).toEqual(['새 육성마']);
    expect(added.commonEventIds).toEqual([itemsOf('common')[0]!.events[0]!.id]);
  });

  it('새 주인이 없거나 아직 이벤트가 없으면 아무것도 쓰지 않는다', async () => {
    const before = [read('chara'), read('support')];
    serve({ chara: ['100101'], support: ['30001'] }, {});
    await collect();
    expect(requests).toEqual(['목록']);
    serve({ chara: ['100101'], support: ['30001', '30270'] }, { 30270: [] });
    await collect();
    expect([read('chara'), read('support')]).toEqual(before);
    // 빈 응답이 캐시에 남아도 다음에 다시 받는다
    serve({ chara: ['100101'], support: ['30001', '30270'] }, { 30270: [KEEP[0]] });
    await collect();
    expect(itemsOf('support').map((o) => o.ownerId)).toEqual(['30001', '30270']);
  });

  it('--refresh-all은 바뀐 것을 적기만 한다', async () => {
    const before = [read('chara'), read('support'), read('common')];
    serve(
      { chara: ['100101'], support: ['30001'] },
      { 100101: KEEP, 30001: [ev('고르는 것', choice('A', '스피드+6', '체력-5'))] },
    );
    await collect({ refreshAll: true });
    expect([read('chara'), read('support'), read('common')]).toEqual(before);
    const report = fs.readFileSync(path.join(dir, 'cache-latest', 'CHANGES.md'), 'utf8');
    expect(report).toContain('support 30001 주인 30001: "그냥 생김" 인벤에서 빠짐');
    expect(report).toContain('support 30001 주인 30001: "고르는 것" 내용이 다름');
    expect(report).toContain('common 0 주인 0: "새해 다짐" 인벤에서 빠짐');
    expect(report).not.toContain('100101');
    // 저장소를 다시 만드는 근거가 되는 원래 캐시는 바뀌지 않는다
    expect(fs.existsSync(path.join(dir, 'cache', 'detail'))).toBe(false);
  });

  it('--offline으로 다시 만들 때도 줄어들면 쓰지 않고 멈춘다', async () => {
    const before = [read('chara'), read('support'), read('common')];
    serve({ chara: ['100101'], support: ['30001'] }, { 100101: KEEP, 30001: [KEEP[0]] });
    await collect({ refreshAll: true });
    await expect(
      collect({ offline: true, cacheDir: path.join(dir, 'cache-latest') }),
    ).rejects.toThrow(/없어지는 것 2건[^]*30001: "그냥 생김" 없어짐[^]*"새해 다짐" 없어짐/);
    expect([read('chara'), read('support'), read('common')]).toEqual(before);
  });
});

describe('줄어든 것 찾기', () => {
  const before = [owner('s', '30001', KEEP), owner('s', '30002', KEEP)];

  it('주인·이벤트·선택지·보상·공통 참조가 줄면 무엇인지 적는다', () => {
    const after = [owner('s', '30001', [ev('고르는 것', choice('A', '스피드+5'))])];
    expect(lostItems('support', before, after)).toEqual([
      'support 30001 주인 30001: "고르는 것" 보상 2→1',
      'support 30001 주인 30001: "그냥 생김" 없어짐',
      'support 30002 주인 30002: 통째로 없어짐(이벤트 2개)',
    ]);
    const chara = { ...owner('c', '100101', KEEP), commonEventIds: ['g0-a', 'g0-b'] };
    expect(lostItems('chara', [chara], [{ ...chara, commonEventIds: ['g0-b'] }])).toEqual([
      'chara 100101 주인 100101: 공통 이벤트 참조 g0-a 없어짐',
    ]);
  });

  it('늘거나 값만 바뀌면 줄어든 것이 아니다', () => {
    const after = [
      owner('s', '30001', [...KEEP, ev('더 생김', choice('A', '지능+5'))]),
      owner('s', '30002', [ev('고르는 것', choice('A', '스피드+9', '체력-5')), KEEP[1]!]),
    ];
    expect(lostItems('support', before, after)).toEqual([]);
    expect(ownerChanges('support', before, after)).toEqual([
      'support 30001 주인 30001: "더 생김" 인벤에 새로 생김',
      'support 30002 주인 30002: "고르는 것" 내용이 다름',
    ]);
  });
});
