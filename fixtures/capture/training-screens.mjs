/**
 * 육성 도우미(T15) 측정용 **합성 육성 녹화**. 실제 게임 화면이 아니다.
 * 저장소의 도감 이미지·공개 데이터(서포트 이벤트·스킬 이름)로 육성 시작 확인 → 턴마다 HUD → 이벤트 → 힌트 문구 →
 * 스킬 화면(스크롤)을 흉내 낸 프레임열을 만든다(개인정보 없음, 결정적).
 * 레이아웃은 packages/capture/profiles/default.json의 training-* 초안과 맞춘다. sharp는 호출하는 쪽이 넘긴다.
 */
import { rng } from '../shared/random.mjs';
import { jpeg } from '../shared/raster.mjs';
import { eventFrame, hudFrame, skillsContent, skillsFrame, startFrame } from './training-frames.mjs';
import { dateOf, trainingTruth } from './training-truth.mjs';

/**
 * 합성 육성 녹화 하나: 시작 화면 → 턴(HUD 2장, 짝수 턴은 이벤트 3장 + 힌트 2장) → 스킬 화면 스크롤.
 * frameKinds(정답 화면 종류)와 truth를 함께 준다.
 */
export async function trainingScenario(sharp, o = {}) {
  const W = o.width ?? 1080;
  const H = o.height ?? 1920;
  const q = o.jpeg ?? 82;
  const t = trainingTruth(o.seed ?? 3);
  const r = rng(o.seed ?? 3);
  const frames = [];
  const kinds = [];
  const push = (kind, make) => {
    kinds.push(kind);
    frames.push(async () => jpeg(sharp, await make(), q));
  };
  for (let i = 0; i < 3; i++) push('training-start', () => startFrame(sharp, W, H, t.deck, 10 + i));

  const turns = [];
  const stats = [92, 88, 85, 80, 90];
  let pt = 120;
  const hints = {};
  let ev = 0;
  for (let k = 0; k < 12; k++) {
    const turn = 13 + k;
    const turnTruth = { turn, dateText: dateOf(turn), turnsLeft: 72 - turn, stats: [...stats], pt, mood: Math.floor(r() * 5), energy: 30 + Math.floor(r() * 7) * 10 };
    turns.push(turnTruth);
    push('training-hud', () => hudFrame(sharp, W, H, turnTruth, 100 + k * 3));
    push('training-hud', () => hudFrame(sharp, W, H, turnTruth, 101 + k * 3));
    if (k % 2 === 1 && ev < t.events.length) {
      const e = t.events[ev++];
      for (let f = 0; f < 3; f++) push('training-event', () => eventFrame(sharp, W, H, e, 300 + k * 5 + f));
      hints[e.hint.skillId] = Math.min(5, (hints[e.hint.skillId] ?? 0) + e.hint.lv);
      const text = e.hint.lv > 1 ? `${e.hint.name} 힌트 LV+${e.hint.lv}` : `${e.hint.name}의 힌트 Lv이 올랐다!`;
      for (let f = 0; f < 2; f++) push('training-hint', () => hudFrame(sharp, W, H, turnTruth, 500 + k * 3 + f, text));
    }
    // 다음 턴: 한 스탯 훈련
    const s = Math.floor(r() * 5);
    stats[s] += 10 + Math.floor(r() * 15);
    stats[(s + 1) % 5] += Math.floor(r() * 6);
    pt += 10 + Math.floor(r() * 20);
  }

  // 스킬 화면: 힌트 받은 스킬 + 다른 스킬 몇 개
  const extra = [...t.skills.values()].filter((s) => s.localized && s.cost && !hints[s.id] && s.name.length >= 3).slice(40, 46);
  const skillRows = [
    ...Object.entries(hints).map(([id, lv]) => ({ id, name: t.skills.get(id).name, hintLv: lv, cost: t.skills.get(id).cost ?? 180 })),
    ...extra.map((s) => ({ id: s.id, name: s.name, hintLv: 0, cost: s.cost })),
  ];
  const content = await skillsContent(sharp, W, H, skillRows);
  const windowH = Math.round(0.79 * H);
  const end = Math.max(0, content.height - windowH);
  const offsets = [0, 0];
  for (let o2 = 0; o2 < end; ) {
    o2 = Math.min(end, o2 + Math.round(windowH * 0.1 * (0.7 + r() * 0.6)));
    offsets.push(o2);
  }
  offsets.push(end, end);
  offsets.forEach((off, i) => push('training-skills', async () => skillsFrame(W, H, content, off, 700 + i)));

  return {
    name: 'training',
    frames,
    frameKinds: kinds,
    truth: { deck: t.deck, turns, events: t.events, hints, skillRows },
  };
}
