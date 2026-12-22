/** 합성 녹화의 정답과 이름 사전. 모두 공개 데이터에서 고정 시드로 고른다 */
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, readJson } from '../shared/public-data.mjs';
import { pick, rng } from '../shared/random.mjs';

const BLUE_FACTORS = ['스피드', '스태미나', '파워', '근성', '지능'];
const RED_FACTORS = ['잔디', '더트', '단거리', '마일', '중거리', '장거리', '도주', '선행', '선입', '추입'];

/** 인자 이름 사전(인식기 보정용): 청·적 + 스킬 이름 + 특수 인자 */
export function factorDictionary() {
  const skills = readJson('skills/index.json').items.filter((s) => s.localized).map((s) => s.name);
  const special = readJson('factor-catalog.json').items.map((f) => f.name);
  return [...new Set([...BLUE_FACTORS, ...RED_FACTORS, ...skills, ...special])];
}

/** SSR 서포트 한국어 이름·칭호(id → { name, title }). 칭호가 일본어뿐이면 null */
export function supportNames() {
  const out = new Map();
  for (const s of readJson('supports.json').items) {
    if (s.rarity !== 3) continue;
    const kr = s.title && /[가-힣]/.test(s.title) ? s.title : null;
    out.set(s.id, { name: s.name ?? s.nameJa ?? '', title: kr });
  }
  return out;
}

/** 시나리오별 정답 데이터(결정적) */
export function truthData(seed = 1) {
  const r = rng(seed);
  const cards = fs.readdirSync(path.join(ASSETS, 'cards')).map((f) => f.replace('.webp', '')).sort();
  const supportsAll = readJson('supports.json').items.filter((s) => s.rarity === 3).map((s) => s.id);
  const have = new Set(fs.readdirSync(path.join(ASSETS, 'supports')).map((f) => f.replace('.webp', '')));
  const ssr = supportsAll.filter((id) => have.has(id)).sort();
  const skills = readJson('skills/index.json').items;
  const white = skills.filter((s) => s.localized && s.factorEligible && s.rarity === 1).map((s) => s.name);
  const green = skills.filter((s) => s.localized && s.rarity === 5).map((s) => s.name).filter((n) => n.length <= 11);
  const factors = [];
  for (let i = 0; i < 24; i++) {
    const kind = i < 3 ? 'blue' : i < 6 ? 'red' : i < 8 ? 'green' : 'white';
    const pool = kind === 'blue' ? BLUE_FACTORS : kind === 'red' ? RED_FACTORS : kind === 'green' ? green : white;
    let name;
    do name = pool[Math.floor(r() * pool.length)];
    while (factors.some((f) => f.name === name) || name.length > 11);
    factors.push({ name, stars: 1 + Math.floor(r() * 3), color: kind });
  }
  return {
    cards: pick(r, cards, 40),
    supports: pick(r, ssr, 28).map((id, i) => ({ id, limitBreak: i % 5 })),
    factors,
  };
}
