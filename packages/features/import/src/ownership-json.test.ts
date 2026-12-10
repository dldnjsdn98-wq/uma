import { describe, expect, it } from 'vitest';
import { ownershipToJson, parseOwnershipJson, serializeOwnershipJson } from './ownership-json.ts';

const catalog = {
  cards: new Set(['100101', '100102']),
  supportRarity: new Map([
    ['30001', 3],
    ['30002', 3],
    ['20001', 2],
  ]),
};

describe('보유목록 JSON', () => {
  it('정상 파일을 읽는다(숫자 id·중복 허용)', () => {
    const r = parseOwnershipJson(
      JSON.stringify({
        kind: 'owned-from-screenshots',
        cards: ['100101', 100101],
        supports: ['30001'],
      }),
      catalog,
    );
    expect(r).toEqual({ ok: true, value: { cards: ['100101'], supports: ['30001'] } });
  });
  it('하나라도 틀리면 전체를 거부한다', () => {
    const p = (o: unknown) => parseOwnershipJson(JSON.stringify(o), catalog);
    const kind = 'owned-from-screenshots';
    expect(parseOwnershipJson('{', catalog)).toMatchObject({
      ok: false,
      error: { code: 'not-json' },
    });
    expect(p({ kind: 'x' })).toMatchObject({ error: { code: 'wrong-kind' } });
    expect(p({ kind, cards: 'a' })).toMatchObject({ error: { code: 'bad-shape' } });
    expect(p({ kind, cards: ['100101', '999999'] })).toMatchObject({
      error: { code: 'unknown-card', ids: ['999999'] },
    });
    expect(p({ kind, supports: ['39999'] })).toMatchObject({ error: { code: 'unknown-support' } });
    expect(p({ kind, supports: ['30001', '20001'] })).toMatchObject({
      error: { code: 'not-ssr', ids: ['20001'] },
    });
  });
  it('내보내기 → 가져오기 왕복', () => {
    const text = serializeOwnershipJson(
      { cards: ['100102', '100101', '100101'], supports: ['30002', '20001', '30001'] },
      catalog,
    );
    expect(JSON.parse(text)).toEqual({
      kind: 'owned-from-screenshots',
      cards: ['100101', '100102'],
      supports: ['30001', '30002'],
    });
    expect(parseOwnershipJson(text, catalog)).toEqual({
      ok: true,
      value: { cards: ['100101', '100102'], supports: ['30001', '30002'] },
    });
  });
  it('T02 ownership.all() 형태에서 바로 내보낸다', () => {
    const text = ownershipToJson({
      cards: new Set(['100102', '100101']),
      ssr: new Map([
        ['30002', 4],
        ['30001', null],
      ]),
    });
    expect(parseOwnershipJson(text, catalog)).toEqual({
      ok: true,
      value: { cards: ['100101', '100102'], supports: ['30001', '30002'] },
    });
  });
});
