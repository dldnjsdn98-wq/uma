/**
 * 인자 목록 합성 화면(SVG, 개인정보 없음, 결정적). 실제 게임 캡처가 없어 게임 인자 카드의 배치를 흉내 낸다.
 * - 2열 카드: 카드 바탕(청·적·녹·흰) + 이름 + 가운데 금색 별 줄(채운 별 = 별 수, 빈 별 = 회색)
 * - 1열 목록: 흰 바탕 줄마다 "이름" + 금색 별 아이콘
 * 그림은 호출하는 쪽이 sharp 등으로 래스터화한다(한글 글꼴 필요).
 */

/** mulberry32 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CARD_COLORS = {
  stat: '#4682e6',
  aptitude: '#e65a6e',
  unique: '#46b43c',
  skill: '#f5f5f0',
};
const GOLD = '#ffbe28';
const EMPTY = '#c8c8c8';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function star(cx, cy, r, fill) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
}

/**
 * 2열 카드 화면. entries: { name, stars(1~3), tone('stat'|'aptitude'|'unique'|'skill') }[]
 * 열 폭 500, 카드 높이 110, 왼쪽 열부터 행 순서로 채운다(읽기 순서 = 행 → 열).
 */
export function factorCardsSvg(entries, { columnWidth = 500, font = 'WenQuanYi Zen Hei' } = {}) {
  const W = columnWidth;
  const H = 110;
  const rows = Math.ceil(entries.length / 2);
  const parts = [];
  entries.forEach((e, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x0 = col * W;
    const y0 = 20 + row * (H + 14);
    const bg = CARD_COLORS[e.tone] ?? CARD_COLORS.skill;
    const ink = e.tone === 'skill' ? '#784628' : '#ffffff';
    const size = e.name.length > 12 ? Math.floor((W * 0.7) / e.name.length) : 30;
    parts.push(`<rect x="${x0 + W * 0.04}" y="${y0}" width="${W * 0.92}" height="${H}" rx="10" fill="${bg}"/>`);
    parts.push(
      `<text x="${x0 + W * 0.14}" y="${y0 + 46}" font-size="${size}" font-family="${font}" fill="${ink}">${esc(e.name)}</text>`,
    );
    for (let s = 0; s < 3; s++)
      parts.push(star(x0 + W / 2 + (s - 1) * 30, y0 + 78, 12, s < e.stars ? GOLD : EMPTY));
  });
  const height = 20 + rows * (H + 14) + 10;
  return {
    width: W * 2,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${parts.join('')}</svg>`,
  };
}

/** 1열 목록 화면: 줄마다 이름 + 별 아이콘(별을 글자로 적지 않음) */
export function factorListSvg(entries, { width = 900, font = 'WenQuanYi Zen Hei' } = {}) {
  const LH = 90;
  const parts = [];
  entries.forEach((e, i) => {
    const y = 30 + i * LH;
    parts.push(`<text x="40" y="${y + 36}" font-size="34" font-family="${font}" fill="#3c2814">${esc(e.name)}</text>`);
    for (let s = 0; s < e.stars; s++) parts.push(star(60 + s * 34, y + 64, 13, GOLD));
  });
  const height = 30 + entries.length * LH + 20;
  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${parts.join('')}</svg>`,
  };
}

/** 이름 목록에서 무작위 개체(결정적) */
export function sampleIndividual(r, pool, n) {
  const copy = [...pool];
  const out = [];
  while (out.length < n && copy.length) {
    const e = copy.splice(Math.floor(r() * copy.length), 1)[0];
    out.push({ ...e, stars: 1 + Math.floor(r() * 3) });
  }
  return out;
}
