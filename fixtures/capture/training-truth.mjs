/** 합성 육성 녹화의 정답(덱·이벤트·힌트)과 날짜 문구 */
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, DATA, readJson } from '../shared/public-data.mjs';
import { rng } from '../shared/random.mjs';

/** 덱·이벤트·힌트 정답(공개 데이터에서 결정적으로 고름) */
export function trainingTruth(seed = 3) {
  const r = rng(seed);
  const skills = new Map(readJson('skills/index.json').items.map((s) => [s.id, s]));
  const supports = readJson('supports.json').items.filter(
    (s) => s.rarity === 3 && fs.existsSync(path.join(ASSETS, 'supports', `${s.id}.webp`)) && fs.existsSync(path.join(DATA, 'events/support', `${s.id}.json`)),
  );
  const cards = readJson('cards.json').items.filter(
    (c) => fs.existsSync(path.join(ASSETS, 'cards', `${c.id}.webp`)) && fs.existsSync(path.join(DATA, 'events/chara', `${c.id}.json`)),
  );
  const hintEvents = (file) =>
    file.items.filter((e) => {
      const c = e.choices[0];
      const h = c?.outcomes[0]?.rewards.find((x) => x.type === 'skillHint' && x.skillId && skills.get(x.skillId)?.localized);
      return h && e.nameKo.length >= 6 && c.label;
    });
  const pickSupports = [];
  const used = new Set();
  while (pickSupports.length < 6) {
    const s = supports[Math.floor(r() * supports.length)];
    if (used.has(s.characterId)) continue;
    const file = readJson(`events/support/${s.id}.json`);
    if (hintEvents(file).length < 1) continue;
    used.add(s.characterId);
    pickSupports.push({ s, file });
  }
  const trainee = cards[Math.floor(r() * cards.length)];
  const parents = [0, 1].map(() => cards[Math.floor(r() * cards.length)].id);
  const events = [];
  for (const { s, file } of pickSupports) {
    const e = hintEvents(file)[0];
    const c = e.choices[0];
    const h = c.outcomes[0].rewards.find((x) => x.type === 'skillHint' && x.skillId && skills.get(x.skillId)?.localized);
    events.push({
      id: e.id,
      supportId: s.id,
      title: e.nameKo,
      choices: e.choices.filter((x) => x.label).slice(0, 3).map((x) => x.label),
      hint: { skillId: h.skillId, name: skills.get(h.skillId).name, lv: h.hintLv ?? 1 },
    });
  }
  return {
    deck: { trainee: trainee.id, supports: pickSupports.map((p) => p.s.id), parents },
    events,
    skills,
  };
}

const YEARS = ['주니어급', '클래식급', '시니어급'];
/** 턴 번호(1~72) → 게임 날짜 문구 */
export const dateOf = (turn) => {
  const y = Math.floor((turn - 1) / 24);
  const m = Math.floor(((turn - 1) % 24) / 2) + 1;
  return `${YEARS[y]} ${m}월 ${(turn - 1) % 2 ? '후반' : '전반'}`;
};
