import fs from 'node:fs';
import path from 'node:path';
import * as S from '@uma/schema/data';
import { marginsPath } from '@uma/data';
import { UTOOLS_MARGINS_DIR, type UtoolsMarginsSource } from '../collect/utools-margins';
import { UTOOLS_BASE } from '../collect/utools-parse';
import { MARGINS_SCOPE, buildMargins } from '../steps/margins';
import { readJson } from '../util';
import { UT, type BuildContext } from './context';

/** 마신차: sources/utools-margins/{courseKey}.json(collect utools-margins가 받은 행) → margins/{courseKey}.json */
export function emitMargins({ emit }: BuildContext, courseKeys: ReadonlySet<string>): void {
  const marginSources = fs.existsSync(UTOOLS_MARGINS_DIR)
    ? fs
        .readdirSync(UTOOLS_MARGINS_DIR)
        .filter((f) => /^\d+\.json$/.test(f))
        .map((f) => readJson<UtoolsMarginsSource>(path.join(UTOOLS_MARGINS_DIR, f)))
        .sort((a, b) => Number(a.courseKey) - Number(b.courseKey))
    : [];
  const marginIndex: { courseKey: string; file: string; rows: number }[] = [];
  let marginsChecked = '';
  for (const src of marginSources) {
    const m = buildMargins(src);
    if (!courseKeys.has(m.courseKey)) throw new Error(`마신차: 없는 코스 ${m.courseKey}`);
    if (m.checkedAt > marginsChecked) marginsChecked = m.checkedAt;
    emit(marginsPath(m.courseKey), S.MarginsFile, {
      schemaVersion: 1,
      meta: { sources: [{ name: `${UT} 스킬 마신차`, url: m.source, checkedAt: m.checkedAt }] },
      courseKey: m.courseKey,
      scope: m.scope,
      assumptions: m.assumptions,
      coverage: m.coverage,
      items: m.items,
    });
    marginIndex.push({
      courseKey: m.courseKey,
      file: marginsPath(m.courseKey),
      rows: m.items.length,
    });
  }
  emit('margins/index.json', S.MarginsIndex, {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${UT} 스킬 마신차`,
          url: UTOOLS_BASE,
          ...(marginsChecked ? { checkedAt: marginsChecked } : {}),
        },
      ],
      notes: [MARGINS_SCOPE],
    },
    items: marginIndex,
  });
}
