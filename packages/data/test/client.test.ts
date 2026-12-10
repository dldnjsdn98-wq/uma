import { describe, expect, it, vi } from 'vitest';
import { createDataClient, DataLoadError, fetchFromBaseUrl } from '../src/client';

const offset = {
  schemaVersion: 1,
  meta: { sources: [] },
  method: 'test',
  anchors: [{ jpDate: '2021-01-01', krDate: '2022-04-22', offsetDays: 476, support: 1 }],
  extrapolation: { krDaysPerJpDay: 1, fittedFrom: '2021-01-01', fittedTo: '2021-01-01' },
};

describe('createDataClient', () => {
  it('같은 파일은 한 번만 불러온다(캐시)', async () => {
    const fetchJson = vi.fn(async () => offset);
    const c = createDataClient({ fetchJson });
    const [a, b] = await Promise.all([c.load('krJpOffset'), c.load('krJpOffset')]);
    expect(a).toEqual(b);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(fetchJson).toHaveBeenCalledWith('kr-jp-offset.json');
    c.clear();
    await c.load('krJpOffset');
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });
  it('실패는 캐시하지 않아 다시 시도할 수 있다', async () => {
    let n = 0;
    const c = createDataClient({
      fetchJson: async () => {
        if (n++ === 0) throw new Error('network');
        return offset;
      },
    });
    await expect(c.load('krJpOffset')).rejects.toBeInstanceOf(DataLoadError);
    await expect(c.load('krJpOffset')).resolves.toMatchObject({ method: 'test' });
  });
  it('스키마가 맞지 않으면 DataLoadError', async () => {
    const c = createDataClient({ fetchJson: async () => ({ ...offset, anchors: [] }) });
    await expect(c.load('krJpOffset')).rejects.toThrow(/스키마 불일치/);
    const loose = createDataClient({
      fetchJson: async () => ({ ...offset, anchors: [] }),
      validate: false,
    });
    await expect(loose.load('krJpOffset')).resolves.toBeTruthy();
  });
  it('없는 필수 파일은 오류, 선택 파일(마신차·이벤트)은 null', async () => {
    const c = createDataClient({ fetchJson: async () => null });
    await expect(c.load('cards')).rejects.toThrow(/파일 없음/);
    await expect(c.margins('99999')).resolves.toBeNull();
    await expect(c.trainingEvents('support', '30001')).resolves.toBeNull();
  });
  it('선택 파일도 네트워크 오류는 캐시하지 않고, 잘못된 키는 거부한다', async () => {
    let n = 0;
    const c = createDataClient({
      fetchJson: async () => {
        if (n++ === 0) throw new Error('blip');
        return null;
      },
    });
    await expect(c.margins('10906')).rejects.toBeInstanceOf(DataLoadError);
    await expect(c.margins('10906')).resolves.toBeNull();
    await expect(c.guide('../../package')).rejects.toThrow(/잘못된 키/);
    await expect(c.course('abc')).rejects.toThrow(/잘못된 키/);
  });
  it('guides(eventId): 매니페스트 순서로 본문을 읽고 키가 다르면 실패한다', async () => {
    const body = (key: string, eventId: string) => ({
      schemaVersion: 2,
      key,
      eventId,
      kind: 'campaign',
      title: key,
      publishedAt: null,
      checkedAt: null,
      links: [],
      scenario: null,
      groups: [
        {
          id: 'leader',
          pace: '2',
          note: null,
          source: null,
          required: [],
          recommended: [],
          conditional: [],
          parentSkills: [],
          presets: [],
        },
      ],
      runners: [],
    });
    const entry = (key: string, eventId: string) => ({
      key,
      eventId,
      kind: 'campaign',
      title: key,
      file: `guides/${key}.json`,
      checkedAt: null,
      sources: [],
    });
    const files: Record<string, unknown> = {
      'guides/manifest.json': {
        schemaVersion: 1,
        meta: { sources: [] },
        items: [entry('cm1/b', 'cm1'), entry('cm1/a', 'cm1'), entry('cm2/a', 'cm2')],
      },
      'guides/cm1/b.json': body('cm1/b', 'cm1'),
      'guides/cm1/a.json': body('cm1/a', 'cm1'),
      'guides/cm2/a.json': body('cm1/a', 'cm2'),
    };
    const c = createDataClient({ fetchJson: async (p) => files[p] ?? null });
    expect((await c.guides('cm1')).map((g) => g.key)).toEqual(['cm1/b', 'cm1/a']);
    await expect(c.guides()).rejects.toThrow(/키가 다름/);
  });
  it('fetchFromBaseUrl: 404는 null, 그 외 오류는 throw', async () => {
    const fake = vi.fn(async (url: string) => {
      if (url.endsWith('missing.json')) return new Response('', { status: 404 });
      if (url.endsWith('boom.json')) return new Response('', { status: 500 });
      return new Response(JSON.stringify({ ok: url }), { status: 200 });
    }) as unknown as typeof fetch;
    const f = fetchFromBaseUrl('/data', fake);
    await expect(f('a.json')).resolves.toEqual({ ok: '/data/a.json' });
    await expect(f('missing.json')).resolves.toBeNull();
    await expect(f('boom.json')).rejects.toThrow('HTTP 500');
  });
});
