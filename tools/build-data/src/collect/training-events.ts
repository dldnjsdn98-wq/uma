/**
 * TRN-04 서포트·육성마 이벤트(한국어 제목·선택지·스킬 힌트).
 *
 * 확보 현황
 * - legacy/dist/data/supports/*.json 의 events: 일본어 원문(서포트 557장, 이벤트 2,496개, 선택지 4,134개, 스킬 효과 1,710건).
 *   한국어 제목·선택지 없음, 육성마(카드) 이벤트 없음.
 * - 후보 출처: GameTora 이벤트 도우미 데이터(training_events/{ssr,sr,friend,group,char,char_card,shared,scenario}, ko 페이지 제공).
 *
 * 이 골격
 * - `--from-legacy`(기본): legacy 일본어 이벤트를 TrainingEventsFile 초안으로 변환해 --out에 쓴다(title은 비워 둠 → 번역·대조 필요).
 * - `--raw`에 GameTora training_events 파일이 있으면 한국어 제목을 이벤트 id로 붙인다(파일 형식은 수집 후 확정).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TrainingEventsFile } from '@uma/schema/data';
import { LEGACY_DATA } from '../paths';
import { readJson, sid, stringify, writeFile } from '../util';

export function legacySupportEvents(support: any): TrainingEventsFile['items'] {
  return (support.events ?? []).map((e: any) => ({
    id: String(e.id),
    title: '',
    titleJa: e.title ?? null,
    chainStep: null,
    choices: (e.choices ?? []).map((c: any) => ({
      label: c.text ?? '',
      outcome: '',
      skillHints: (c.results ?? [])
        .flatMap((r: any) => r.effects ?? [])
        .filter((x: any) => x.skillId != null)
        .map((x: any) => ({
          skillId: sid(x.skillId),
          level: typeof x.val === 'number' ? x.val : null,
        })),
    })),
  }));
}

export async function collectTrainingEvents({
  out,
  raw,
}: {
  out?: string;
  raw?: string;
}): Promise<void> {
  if (!out) throw new Error('--out <폴더>가 필요합니다');
  const dir = path.join(LEGACY_DATA, 'supports');
  let files = 0;
  for (const f of fs
    .readdirSync(dir)
    .filter((x) => x.endsWith('.json'))
    .sort()) {
    const s = readJson(path.join(dir, f));
    const items = legacySupportEvents(s);
    if (!items.length) continue;
    const draft: TrainingEventsFile = {
      schemaVersion: 1,
      meta: {
        sources: [{ name: 'ウマ娘.攻略.tools 서포트 이벤트(일본어, legacy 수집본)' }],
        notes: ['초안: title(한국어)·outcome 미기입. 한국어 출처와 대조 후 sources/로 옮긴다'],
      },
      owner: { kind: 'support', id: sid(s.id) },
      items,
    };
    writeFile(path.join(out, 'support', `${sid(s.id)}.json`), stringify(draft, true));
    files++;
  }
  console.log(`training-events: 서포트 이벤트 초안 ${files}개 → ${out}/support (한국어 미기입)`);
  if (raw)
    console.log(
      'training-events: GameTora 한국어 대조는 수집 파일 형식 확정 후 구현(지시서 미확보 항목 참고)',
    );
}
