export interface SynthEntry {
  name: string;
  stars: number;
  tone: 'stat' | 'aptitude' | 'unique' | 'skill';
}
export interface SynthSvg {
  width: number;
  height: number;
  svg: string;
}
export const CARD_COLORS: Record<SynthEntry['tone'], string>;
export function rng(seed: number): () => number;
export function factorCardsSvg(entries: SynthEntry[], o?: { columnWidth?: number; font?: string }): SynthSvg;
export function factorListSvg(entries: SynthEntry[], o?: { width?: number; font?: string }): SynthSvg;
export function sampleIndividual(
  r: () => number,
  pool: Omit<SynthEntry, 'stars'>[],
  n: number,
): SynthEntry[];
