export function collectionScreenshot(
  sharp: unknown,
  o: {
    kind: 'cards' | 'supports';
    ids: string[];
    columns?: number;
    tile?: number;
    width?: number;
    seed?: number;
    jpeg?: number;
  },
): Promise<{
  width: number;
  height: number;
  data: Uint8ClampedArray;
  layout: { id: string; x: number; y: number }[];
}>;

export function scoreOwnership(
  groups: { x: number; y: number; ids: string[] }[],
  layout: { id: string; x: number; y: number }[],
): { truth: number; top: number; any: number; extra: number; missed: string[] };
