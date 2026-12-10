type Rgba = { width: number; height: number; data: Uint8ClampedArray };
type FactorColor = 'blue' | 'red' | 'green' | 'white';

export interface ScenarioTruth {
  cards?: string[];
  supports?: { id: string; limitBreak: number }[];
  factors?: { name: string; stars: number; color: FactorColor }[];
}

export interface CaptureScenario {
  name: string;
  kind: string;
  frames: (() => Promise<Rgba>)[];
  /** 프레임별 정답 화면 종류(없으면 모두 kind) */
  frameKinds?: string[];
  truth: ScenarioTruth;
}

export const FACTOR_COLORS: Record<FactorColor, [number, number, number]>;
export const BLUE_FACTORS: string[];
export const RED_FACTORS: string[];
export function factorDictionary(): string[];
export function truthData(seed?: number): Required<ScenarioTruth>;
export function scrollOffsets(
  contentH: number,
  windowH: number,
  o?: { step?: number; pauses?: number; seed?: number },
): number[];
export function captureScenarios(
  sharp: unknown,
  o?: {
    width?: number;
    height?: number;
    seed?: number;
    jpeg?: number;
    letterbox?: { width: number; height: number };
  },
): Promise<CaptureScenario[]>;
