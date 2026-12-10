export interface SynthImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}
export function rng(seed: number): () => number;
export function receiptList(o?: { width?: number; height?: number; seed?: number }): SynthImage;
export function receiptScreens(o?: {
  list?: SynthImage;
  offsets?: number[];
  windowHeight?: number;
  header?: number;
  footer?: number;
}): {
  screens: SynthImage[];
  crop: { top: number; bottom: number; left: number; right: number };
  header: number;
  footer: number;
  windowHeight: number;
  offsets: number[];
  expectedHeight: number;
  list: SynthImage;
};

export function stitchScenarios(): {
  name: string;
  fx: ReturnType<typeof receiptScreens>;
  order: number[];
}[];
