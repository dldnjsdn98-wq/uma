/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DATA_SOURCES, LIBRARY_LICENSES } from './about.ts';

const GENERATED = path.resolve(import.meta.dirname, '../../../data/generated');

interface Source {
  name: string;
  url?: string;
  checkedAt?: string;
}

/** 데이터 파일 안의 모든 `sources` 배열(파일 meta·항목별 근거). 이름·주소·확인일이 같은 것은 하나로 */
function generatedSources(): Source[] {
  const seen = new Map<string, Source>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    for (const [k, child] of Object.entries(v)) {
      if (k === 'sources' && Array.isArray(child)) {
        for (const s of child as Source[])
          if (typeof s?.name === 'string')
            seen.set(`${s.name}|${s.url ?? ''}|${s.checkedAt ?? ''}`, s);
      } else walk(child);
    }
  };
  for (const rel of readdirSync(GENERATED, { recursive: true, encoding: 'utf8' }))
    if (rel.endsWith('.json')) walk(JSON.parse(readFileSync(path.join(GENERATED, rel), 'utf8')));
  return [...seen.values()];
}

const groupOf = (s: Source) =>
  DATA_SOURCES.find((g) => g.match.test(s.name) || (s.url ? g.match.test(s.url) : false));

describe('설정 > 정보 데이터 출처', () => {
  const sources = generatedSources();

  it('데이터 파일의 모든 출처가 묶음 하나에 들어간다', () => {
    expect(sources.length).toBeGreaterThan(10);
    expect(sources.filter((s) => !groupOf(s)).map((s) => s.name)).toEqual([]);
  });

  it('묶음마다 실제 출처가 하나 이상 있다(항목별 근거 포함)', () => {
    for (const g of DATA_SOURCES)
      expect(
        sources.some((s) => groupOf(s) === g),
        g.name,
      ).toBe(true);
  });

  it('묶음 확인일이 데이터의 가장 늦은 확인일과 같다', () => {
    for (const g of DATA_SOURCES) {
      const dates = sources
        .filter((s) => groupOf(s) === g)
        .map((s) => s.checkedAt)
        .filter((d): d is string => !!d)
        .sort();
      expect({ name: g.name, checkedAt: g.checkedAt }).toEqual({
        name: g.name,
        checkedAt: dates.at(-1) ?? null,
      });
    }
  });

  it('T01 결정의 출처(GameTora·攻略.tools·인벤·일본 공식 공지·사용자 시트)가 모두 있다', () => {
    const names = DATA_SOURCES.map((g) => g.name).join(' ');
    for (const n of ['GameTora', '攻略.tools', '인벤', '일본 공식 공지', '사용자 시트'])
      expect(names).toContain(n);
  });

  it('라이브러리 라이선스 경로는 겹치지 않는다', () => {
    const paths = LIBRARY_LICENSES.map((l) => l.path);
    expect(new Set(paths).size).toBe(paths.length);
  });
});
