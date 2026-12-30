import { describe, expect, it } from 'vitest';
import { validateFeatures } from '@uma/runtime';
import feature from './index.ts';

describe('가져오기 FeatureModule', () => {
  it('등록표 검사를 통과한다(id = intent 접두어)', () => {
    expect(validateFeatures([feature])).toEqual([]);
    expect(Object.keys(feature.intents ?? {})).toEqual([
      'imports.openWithImages',
      'imports.setPaused',
      'imports.applyFactors',
      'imports.undoApplyFactors',
    ]);
    expect(feature.nav).toMatchObject({ hidden: true });
  });
});
