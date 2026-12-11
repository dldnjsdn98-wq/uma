type Rgba = { width: number; height: number; data: Uint8ClampedArray };

export const MOOD_TEXT: string[];

export interface TrainingScenarioTruth {
  deck: { trainee: string; supports: string[]; parents: string[] };
  turns: {
    turn: number;
    dateText: string;
    turnsLeft: number;
    stats: number[];
    pt: number;
    mood: number;
    energy: number;
  }[];
  events: {
    id: string;
    supportId: string;
    title: string;
    choices: string[];
    hint: { skillId: string; name: string; lv: number };
  }[];
  hints: Record<string, number>;
  skillRows: { id: string; name: string; hintLv: number; cost: number }[];
}

export interface TrainingScenario {
  name: string;
  frames: (() => Promise<Rgba>)[];
  frameKinds: string[];
  truth: TrainingScenarioTruth;
}

export function trainingScenario(
  sharp: unknown,
  o?: { width?: number; height?: number; seed?: number; jpeg?: number },
): Promise<TrainingScenario>;
