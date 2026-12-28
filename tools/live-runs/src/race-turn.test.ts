/** 화면 값만으로 레이스를 뛴 턴을 아는 규칙(domain `inferAction`, T25)을 실제로 고른 행동과 견준다 */
import { inferAction, type TurnSnapshot } from '@uma/domain/training';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { readFolder } from './compare.ts';
import { loadGameData } from './names.ts';
import { readVideo } from './read-video.ts';
import type { TurnRow } from './run.ts';

const snap = (t: TurnRow): TurnSnapshot => ({
  turn: t.turn!,
  dateText: null,
  turnsLeft: t.turnsLeft,
  stats: t.stats,
  skillPt: t.skillPt,
  mood: t.mood,
  energy: t.energy,
  at: 0,
  edited: false,
});

it('레이스라고 한 턴은 실제로 레이스다', async () => {
  const { videos } = await readFolder(fileURLToPath(new URL('../data/', import.meta.url)));
  const { names } = await loadGameData();
  let races = 0;
  let found = 0;
  const wrong: string[] = [];
  for (const [id, text] of videos) {
    const turns = readVideo(id, text, names).run?.turns ?? [];
    turns.forEach((a, i) => {
      const b = turns[i + 1];
      if (a.turn == null || !b || b.turn !== a.turn + 1) return;
      if (a.action === '레이스') races++;
      const menu = a.trainings
        .filter((t) => t.pressed)
        .map((t) => ({ selected: t.stat, gains: t.gains, skillPt: t.skillPt }));
      if (inferAction(snap(a), snap(b), menu).kind !== 'race') return;
      if (a.action === '레이스') found++;
      else wrong.push(`${id} ${a.turn} ${a.action}`);
    });
  }
  expect(races).toBeGreaterThan(1000);
  expect(found / races).toBeGreaterThan(0.45);
  expect(wrong.length / (found + wrong.length)).toBeLessThan(0.01);
}, 60_000);
