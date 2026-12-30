/** 한국 화면 실황에서 실제로 나간 레이스가 모두 필요한 팬 수를 찾는다(T25) */
import { fileURLToPath } from 'node:url';
import { findRace } from '@uma/domain/training';
import { expect, it } from 'vitest';
import { readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import { readVideo } from './read-video.ts';

it('나간 레이스마다 필요한 팬 수가 있다', async () => {
  const { races, names } = await loadGameData();
  const { videos } = await readFolder(fileURLToPath(new URL('../data/', import.meta.url)));
  const ran = [...videos]
    .filter(([id]) => id.startsWith('kr-'))
    .flatMap(([id, text]) => readVideo(id, text, names).run?.turns ?? [])
    .filter((t) => t.action === '레이스' && t.turn != null)
    // 이름을 못 읽은 것은 뺀다. 데뷔전은 누구나 나가고 레이스 목록에 없다
    .filter((t) => t.target && t.target !== '주니어급 데뷔전');
  const missing = ran.filter(
    ({ target, turn }) => findRace(races, target, turn!)?.fansNeeded == null,
  );
  expect(missing.map(({ turn, target }) => [turn, target])).toEqual([]);
  expect(ran.length).toBe(505);
});
