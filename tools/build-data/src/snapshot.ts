/**
 * data/raw(저장소 밖, 원본 압축본에서 푼 폴더)에서 빌드에 필요한 작은 부분만 뽑아
 * tools/build-data/sources/*.json 으로 저장한다. 이 파일들은 커밋하므로 `build`는 깨끗한 환경에서도 돈다.
 *
 *   pnpm --filter @uma/build-data snapshot -- --raw <압축본>/data/raw
 */
import fs from 'node:fs';
import path from 'node:path';
import { todayKst } from '@uma/data/server-date';
import { SOURCES } from './paths';
import { readJson, sid, stringify, writeFile, numericSort } from './util';

/** 한국 서버 미출시라 원본에 한국어 이름이 없는 경기장(임시 표기, 한국 출시 때 확인) */
const TRACK_NAME_FALLBACK: Record<string, string> = {
  '10202': '산타 아니타 파크',
  '10203': '델 마',
};

export function snapshot(rawDir: string): void {
  const gt = (f: string) => path.join(rawDir, 'gametora', f);
  for (const f of [
    'racetracks.json',
    'character-cards.json',
    'support-cards.json',
    'skills.json',
    'ko-events-champions-meeting.json',
  ]) {
    if (!fs.existsSync(gt(f))) throw new Error(`원본 파일이 없습니다: ${gt(f)}`);
  }
  // 수집일은 KST 날짜(대회 시작일 KST와 비교한다)
  const collected = todayKst(fs.statSync(gt('ko-events-champions-meeting.json')).mtime);

  // 1) 출시일(일본·한국) — GameTora 카드/서포트 목록
  const cards = readJson<any[]>(gt('character-cards.json'))
    .map((c) => ({ id: sid(c.card_id), jp: c.release ?? null, kr: c.release_ko ?? null }))
    .sort((a, b) => numericSort(a.id, b.id));
  const supports = readJson<any[]>(gt('support-cards.json'))
    .map((c) => ({ id: sid(c.support_id), jp: c.release ?? null, kr: c.release_ko ?? null }))
    .sort((a, b) => numericSort(a.id, b.id));
  writeFile(
    path.join(SOURCES, 'releases.json'),
    stringify(
      {
        source: 'https://gametora.com/ko/umamusume (character-cards, support-cards)',
        snapshotOf: 'data/raw/gametora',
        collectedAt: collected,
        cards,
        supports,
      },
      true,
    ),
  );

  // 2) 코스 형상 — GameTora racetracks
  const tracks = readJson<any[]>(gt('racetracks.json')).map((t) => ({
    id: sid(t.id),
    courses: [...t.courses].sort((a: any, b: any) => a.id - b.id),
  }));
  writeFile(
    path.join(SOURCES, 'racetracks.json'),
    stringify({
      source: 'https://gametora.com/umamusume/racetracks',
      collectedAt: collected,
      tracks,
    }),
  );

  // 3) 경기장 이름 — "OO 경기장◎" 스킬(track_id==N 조건)에서 한국어·일본어 이름을 얻는다
  const names = new Map<string, { name: string | null; nameJa: string | null }>();
  for (const s of readJson<any[]>(gt('skills.json'))) {
    for (const g of s.condition_groups ?? []) {
      const m = /^track_id==(\d+)$/.exec(g.condition ?? '');
      if (!m) continue;
      const ko = /^(.+?) 경기장[◎○×]$/.exec(s.name_ko ?? '');
      const ja = /^(.+?)レース場[◎○×]$/.exec(s.jpname ?? '');
      const cur = names.get(m[1]!) ?? { name: null, nameJa: null };
      if (ko) cur.name = ko[1]!;
      if (ja) cur.nameJa = ja[1]!;
      names.set(m[1]!, cur);
    }
  }
  const trackNames = tracks.map((t) => {
    const n = names.get(t.id);
    const name = n?.name ?? TRACK_NAME_FALLBACK[t.id] ?? null;
    if (!name) throw new Error(`경기장 이름을 찾지 못했습니다: ${t.id}`);
    return { trackId: t.id, name, nameJa: n?.nameJa ?? null, verified: Boolean(n?.name) };
  });
  writeFile(
    path.join(SOURCES, 'tracks.json'),
    stringify(
      {
        source: 'GameTora 스킬 "OO 경기장◎" 명칭에서 추출',
        collectedAt: collected,
        items: trackNames,
      },
      true,
    ),
  );

  // 4) 한국 서버 챔피언스 미팅 일정(과거 + GameTora 예정)
  const cms = readJson<any[]>(gt('ko-events-champions-meeting.json'))
    .map((e) => ({
      id: e.id,
      name: e.name,
      nameEn: e.name_en ?? null,
      start: e.start,
      end: e.end,
      race: e.race,
    }))
    .sort((a, b) => a.id - b.id);
  writeFile(
    path.join(SOURCES, 'kr-champions-meetings.json'),
    stringify(
      {
        source: 'https://gametora.com/ko/umamusume/events (champions meeting, ko)',
        collectedAt: collected,
        items: cms,
      },
      true,
    ),
  );

  console.log(
    `snapshot: cards ${cards.length}, supports ${supports.length}, tracks ${tracks.length}, cm ${cms.length} → ${SOURCES}`,
  );
}
