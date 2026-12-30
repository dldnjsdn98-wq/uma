/**
 * 완료 기준 2: 모든 산출 JSON이 스키마 검증을 통과한다.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DataManifest } from '@uma/schema/data';
import { createDataClient } from '../src/client';
import { schemaForPath } from '../src/files';
import { GENERATED_DIR, readFromDirectory } from '../src/node';

const manifest = DataManifest.parse(
  JSON.parse(readFileSync(path.join(GENERATED_DIR, 'manifest.json'), 'utf8')),
);
const read = (rel: string) => readFileSync(path.join(GENERATED_DIR, rel), 'utf8');

describe('generated 데이터', () => {
  it.each(manifest.files.map((f) => f.path))('%s: 스키마·해시 일치', (rel) => {
    const text = read(rel);
    const entry = manifest.files.find((f) => f.path === rel)!;
    expect(createHash('sha256').update(text).digest('hex')).toBe(entry.sha256);
    const schema = schemaForPath(rel);
    expect(schema, `스키마 없음: ${rel}`).not.toBeNull();
    const r = schema!.safeParse(JSON.parse(text));
    if (!r.success)
      throw new Error(
        r.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('\n'),
      );
  });

  it('참조 무결성: 대회 코스·마신차 코스·카드 캐릭터', async () => {
    const data = createDataClient({ fetchJson: readFromDirectory() });
    const [competitions, courses, margins, cards, characters] = await Promise.all([
      data.load('competitions'),
      data.load('coursesIndex'),
      data.load('marginsIndex'),
      data.load('cards'),
      data.load('characters'),
    ]);
    const keys = new Set(courses.items.map((c) => c.courseKey));
    for (const c of competitions.items) expect(keys.has(c.courseKey), c.id).toBe(true);
    for (const m of margins.items) {
      expect(keys.has(m.courseKey)).toBe(true);
      expect(await data.margins(m.courseKey)).not.toBeNull();
    }
    const chars = new Set(characters.items.map((c) => c.id));
    for (const c of cards.items) expect(chars.has(c.characterId)).toBe(true);
    const course = await data.course(competitions.items.at(-1)!.courseKey);
    expect(course.course.length).toBeGreaterThan(0);
  });

  it('레이스 목록(T06): id 유일, 코스 연결, 출처 GameTora', async () => {
    const data = createDataClient({ fetchJson: readFromDirectory() });
    const [races, courses] = await Promise.all([data.load('races'), data.load('coursesIndex')]);
    expect(races.items.length).toBeGreaterThan(300);
    expect(new Set(races.items.map((r) => r.id)).size).toBe(races.items.length);
    const byKey = new Map(courses.items.map((c) => [c.courseKey, c]));
    for (const r of races.items) {
      const c = byKey.get(r.courseKey);
      expect(c, `${r.id} → ${r.courseKey}`).toBeDefined();
      expect(c!.trackId).toBe(r.trackId);
      expect(c!.length).toBe(r.distance);
    }
    expect(races.meta.sources[0]!.url).toMatch(/^https:\/\/gametora\.com\//);
    const arima = races.items.find((r) => r.nameKo === '아리마 기념' && r.schedule.length);
    expect(arima).toMatchObject({
      grade: 'G1',
      terrain: 'turf',
      distance: 2500,
      direction: 'right',
    });
  });

  it('육성 이벤트(한국어): 공통 이벤트 참조·출처 표기', async () => {
    const data = createDataClient({ fetchJson: readFromDirectory() });
    const common = await data.trainingEvents('common');
    expect(common.items.length).toBeGreaterThan(0);
    expect(common.attribution.text).toContain('인벤');
    const commonIds = new Set(common.items.map((e) => e.id));
    const eventFiles = manifest.files.filter((f) =>
      /^events\/(chara|support)\/\d+\.json$/.test(f.path),
    );
    expect(eventFiles.length).toBeGreaterThan(600);
    for (const f of eventFiles) {
      const [, kind, id] = /^events\/(chara|support)\/(\d+)\.json$/.exec(f.path)!;
      const file = (await data.trainingEvents(kind as 'chara' | 'support', id!))!;
      expect(file.owner).toEqual({ kind, id });
      expect(file.attribution.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const cid of file.commonEventIds)
        expect(commonIds.has(cid), `${f.path} → ${cid}`).toBe(true);
      expect(new Set(file.items.map((e) => e.id)).size).toBe(file.items.length);
    }
  });

  it('시나리오 이벤트: 시나리오가 있고, 공통 이벤트와 id·제목이 겹치지 않는다', async () => {
    const data = createDataClient({ fetchJson: readFromDirectory() });
    const [{ items }, common, scenarios] = await Promise.all([
      data.trainingEvents('scenario'),
      data.trainingEvents('common'),
      data.load('scenarios'),
    ]);
    const known = new Set(scenarios.items.map((s) => s.id));
    const all = [...items, ...common.items];
    for (const e of items) expect(known.has(e.scenarioId), e.nameKo).toBe(true);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    expect(new Set(all.map((e) => e.nameKo)).size).toBe(all.length);
  });

  it('id는 모두 문자열, 서버 날짜 필드가 모두 있다', async () => {
    const data = createDataClient({ fetchJson: readFromDirectory() });
    const [cards, supports] = await Promise.all([data.load('cards'), data.load('supports')]);
    for (const x of [...cards.items, ...supports.items]) {
      expect(typeof x.id).toBe('string');
      expect(Object.keys(x.dates)).toEqual(
        expect.arrayContaining(['jpDate', 'krDate', 'krEstimated']),
      );
      // 한국 미출시로 확인한 항목에는 확정일도 예상일도 없다(D404)
      if (x.dates.krUnreleased) expect([x.dates.krDate, x.dates.krEstimated]).toEqual([null, null]);
      // 한국 확정일과 예상일은 동시에 있지 않다
      expect(x.dates.krDate !== null && x.dates.krEstimated !== null).toBe(false);
    }
  });
});
