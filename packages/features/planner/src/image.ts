/**
 * 그림 저장(PLN-12): 가계도를 SVG(또는 PNG)로 만든다. 색은 화면의 디자인 토큰 값을 읽어 쓴다.
 * 카드 그림은 data URL로 넣어 파일 하나로 완결한다.
 */
import { APTITUDE_NAMES } from '@uma/domain/grades';
import type { DraftNode } from '@uma/domain/lineage';

export interface ImageNode {
  index: number;
  name: string;
  factor: string;
  status: string;
  note?: string;
  badge?: string;
  image?: string;
  failed: boolean;
}

const CARD_W = 245;
const CARD_H = 120;
const COL = 275;
const ROW = 136;
const TITLES = ['최종 주자', '부모', '조부모', '증조부', '현조부'];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface Palette {
  paper: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  danger: string;
  font: string;
}

/** 화면 토큰 → 그림 색 */
export function paletteFromDocument(root: Element = document.documentElement): Palette {
  const css = getComputedStyle(root);
  const v = (name: string) => css.getPropertyValue(`--uma-${name}`).trim();
  return {
    paper: v('bg'),
    surface: v('surface'),
    ink: v('text'),
    muted: v('text-muted'),
    line: v('line'),
    accent: v('accent'),
    danger: v('danger'),
    font: v('font-base') || 'sans-serif',
  };
}

export function lineageSvg(
  nodes: readonly ImageNode[],
  depth: 2 | 4,
  p: Palette,
  withNotes: boolean,
): string {
  const rows = 2 ** depth;
  const width = (depth + 1) * COL + 20;
  const height = rows * ROW + 50;
  const pos = (i: number) => {
    const d = Math.floor(Math.log2(i + 1));
    const span = rows / 2 ** d;
    const row = (i - (2 ** d - 1)) * span;
    return { x: 10 + d * COL, y: 40 + row * ROW + (span * ROW - CARD_H) / 2 };
  };
  const out: string[] = [];
  for (let d = 0; d <= depth; d++)
    out.push(
      `<text x="${10 + d * COL}" y="24" font-size="14" font-weight="700" fill="${p.muted}">${TITLES[d]}</text>`,
    );
  for (const n of nodes) {
    if (n.index === 0) continue;
    const child = Math.floor((n.index - 1) / 2);
    const a = pos(child);
    const b = pos(n.index);
    const x1 = a.x + CARD_W;
    const y1 = a.y + CARD_H / 2;
    const x2 = b.x;
    const y2 = b.y + CARD_H / 2;
    const mid = (x1 + x2) / 2;
    out.push(
      `<path d="M${x1},${y1} H${mid} V${y2} H${x2}" fill="none" stroke="${p.line}" stroke-width="2"/>`,
    );
  }
  for (const n of nodes) {
    const { x, y } = pos(n.index);
    const lines = [
      n.factor,
      n.status,
      withNotes ? [n.badge, n.note].filter(Boolean).join(' ') : '',
    ].filter(Boolean);
    out.push(
      `<g><title>${esc(n.name)}</title><rect x="${x}" y="${y}" width="${CARD_W}" height="${CARD_H}" rx="8" fill="${p.surface}" stroke="${n.failed ? p.danger : n.index < 7 ? p.accent : p.line}" stroke-width="1.5"/>` +
        (n.image
          ? `<image href="${n.image}" x="${x + 8}" y="${y + 8}" width="52" height="52"/>`
          : '') +
        `<text x="${x + 68}" y="${y + 24}" font-size="13" font-weight="700" fill="${p.ink}">#${n.index} ${esc(n.name.slice(0, 16))}</text>` +
        lines
          .map(
            (t, k) =>
              `<text x="${x + 68}" y="${y + 44 + k * 18}" font-size="12" fill="${p.muted}">${esc(t.slice(0, 26))}</text>`,
          )
          .join('') +
        '</g>',
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${esc(p.font)}"><rect width="100%" height="100%" fill="${p.paper}"/>${out.join('')}</svg>`;
}

export const factorText = (n: DraftNode) =>
  n.factor && n.index ? `${APTITUDE_NAMES[n.factor.type]} ${n.factor.stars}★` : '';

/** 그림 URL → data URL(실패하면 undefined) */
export async function toDataUrl(url: string): Promise<string | undefined> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => resolve(undefined);
      r.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

/** SVG → PNG Blob */
export async function svgToPng(svg: string): Promise<Blob> {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('svg'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
