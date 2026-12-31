/**
 * 게임 화면 실시간 인식(T04) 측정용 **합성 화면 녹화**.
 * 실제 녹화가 아니다: 저장소의 도감 이미지(packages/assets/images)와 공개 데이터(스킬·인자 이름)로
 * 게임 목록 화면을 흉내 낸 긴 목록을 그리고, 화면 창이 그 위를 스크롤하는 프레임열을 만든다(개인정보 없음, 결정적).
 * 화면 틀 layout, 목록 내용 list-content, 상세 support-detail, 스크롤·후처리 frames, 정답 truth.
 * 레이아웃은 packages/capture/profiles/default.json(합성 기준 초안)과 맞춘다.
 *
 * sharp는 호출하는 쪽이 넘긴다(이 폴더는 패키지가 아니다).
 */
import { fill, image } from '../shared/pixels.mjs';
import { rng } from '../shared/random.mjs';
import { finish, listFrame, scrollOffsets } from './frames.mjs';
import { chrome, listWindow } from './layout.mjs';
import { cardsContent, factorsContent, supportsContent } from './list-content.mjs';
import { detailFrame } from './support-detail.mjs';
import { supportNames, truthData } from './truth.mjs';

export { chrome, fillA, listWindow } from './layout.mjs';
export { detailFrame } from './support-detail.mjs';
export { factorDictionary, supportNames } from './truth.mjs';

/**
 * 합성 녹화 시나리오. 각 시나리오: { name, kind, frames: (() => Promise<RGBA>)[], truth }
 * 프레임은 필요할 때 만든다(메모리 절약). size: { width, height } 게임 화면(기본 1080×1920).
 */
export async function captureScenarios(sharp, o = {}) {
  const W = o.width ?? 1080;
  const H = o.height ?? 1920;
  const t = truthData(o.seed ?? 1);
  const post = { jpeg: o.jpeg ?? 82, letterbox: o.letterbox };
  const windowH = listWindow(W, H).height;
  const make = (kind, content, offsets, seed) =>
    offsets.map((off, i) => () => finish(sharp, listFrame(kind, content, off, W, H, seed + i), post));

  const cards = await cardsContent(sharp, t.cards, W, 11);
  const supports = await supportsContent(sharp, t.supports, W, 12);
  const factors = await factorsContent(sharp, t.factors, W);

  // 서포트 상세: 칭호·이름 + 큰 그림 + 돌파 + 어두운 정보 패널
  const names = supportNames();
  const detailItems = t.supports.slice(0, 6);
  const detailFrames = detailItems.map((s, i) => () =>
    detailFrame(sharp, { ...s, ...names.get(s.id) }, { W, H, post, seed: 50 + i }),
  );

  const otherFrames = ['skill-purchase', 'home', 'home'].map((kind, i) => async () => {
    const img = kind === 'home' ? image(W, H, [120 + i * 30, 170, 210]) : chrome(kind, W, H, 70 + i);
    const r = rng(80 + i);
    for (let k = 0; k < 30; k++) fill(img, r() * W, (0.1 + r() * 0.8) * H, 40 + r() * 200, 20 + r() * 80, [r() * 255, r() * 255, r() * 255].map(Math.round));
    return finish(sharp, img, post);
  });

  return [
    {
      name: 'owned-cards',
      kind: 'owned-cards',
      frames: make('owned-cards', cards.img, scrollOffsets(cards.img.height, windowH, { seed: 21 }), 100),
      truth: { cards: t.cards },
    },
    {
      name: 'support-list',
      kind: 'support-list',
      frames: make('support-list', supports.img, scrollOffsets(supports.img.height, windowH, { seed: 22 }), 200),
      truth: { supports: t.supports },
    },
    { name: 'support-detail', kind: 'support-detail', frames: detailFrames, truth: { supports: detailItems } },
    {
      name: 'factor-detail',
      kind: 'factor-detail',
      frames: make('factor-detail', factors.img, scrollOffsets(factors.img.height, windowH, { step: 0.08, seed: 23 }), 300),
      truth: { factors: t.factors },
    },
    { name: 'other', kind: 'other', frames: otherFrames, frameKinds: ['skill-purchase', 'other', 'other'], truth: {} },
  ];
}
