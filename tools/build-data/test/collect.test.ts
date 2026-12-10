import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TrainingEventsFile } from '@uma/schema/data';
import { LEGACY_DATA } from '../src/paths';
import { readJson } from '../src/util';
import { legacySupportEvents } from '../src/collect/training-events';

describe('육성 이벤트 초안 변환', () => {
  it('legacy 일본어 서포트 이벤트 → TrainingEventsFile 스키마', () => {
    const items = legacySupportEvents(readJson(path.join(LEGACY_DATA, 'supports/30321.json')));
    expect(items.length).toBeGreaterThan(0);
    const file = {
      schemaVersion: 1,
      meta: { sources: [] },
      owner: { kind: 'support', id: '30321' },
      items,
    };
    expect(TrainingEventsFile.safeParse(file).success).toBe(true);
    expect(items.some((e) => e.choices.some((c) => c.skillHints.length > 0))).toBe(true);
  });
});
