/** snapshot은 원본 압축본에서만 얻는 파일을 만든다. 따로 새로 받는 출시일은 건드리지 않는다(D220) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { snapshot } from '../src/snapshot';

let dir: string;
const at = (...p: string[]) => path.join(dir, ...p);
const write = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshot-'));
  write(at('raw/gametora/racetracks.json'), [{ id: 10001, courses: [{ id: 2 }, { id: 1 }] }]);
  write(at('raw/gametora/skills.json'), [
    {
      name_ko: '삿포로 경기장◎',
      jpname: '札幌レース場◎',
      condition_groups: [{ condition: 'track_id==10001' }],
    },
  ]);
  write(at('raw/gametora/ko-events-champions-meeting.json'), [
    { id: 1, name: '대회', start: 1, end: 2, race: {} },
  ]);
  // 압축본에 든 예전 카드 목록
  write(at('raw/gametora/character-cards.json'), [{ card_id: 100101, release: '2021-02-24' }]);
  write(at('raw/gametora/support-cards.json'), []);
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true });
});

it('새로 받은 releases.json을 예전 원본으로 덮어쓰지 않는다', () => {
  const releases = { collectedAt: '2026-12-23', cards: [{ id: '108101' }], supports: [] };
  write(at('out/releases.json'), releases);
  snapshot(at('raw'), at('out'));
  expect(JSON.parse(fs.readFileSync(at('out/releases.json'), 'utf8'))).toEqual(releases);
  expect(fs.readdirSync(at('out')).sort()).toEqual([
    'kr-champions-meetings.json',
    'racetracks.json',
    'releases.json',
    'tracks.json',
  ]);
  const tracks = JSON.parse(fs.readFileSync(at('out/tracks.json'), 'utf8'));
  expect(tracks.items).toEqual([
    { trackId: '10001', name: '삿포로', nameJa: '札幌', verified: true },
  ]);
});
