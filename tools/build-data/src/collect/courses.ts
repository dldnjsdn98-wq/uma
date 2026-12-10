/**
 * GOAL-02 코스 데이터.
 * 현재: GameTora racetracks(17개 경기장·138개 코스 형상)를 snapshot 단계에서 sources/racetracks.json으로 확보 → build가 courses/*.json 생성.
 * 이 골격은 최신 racetracks를 다시 받아 --out에 저장한다(검토 후 `snapshot`과 같은 형식으로 sources에 반영).
 * 미확보: 코스별 레이스 이름(G1 등)·한국 서버 코스 보정 이력(history/pre_* 파일은 일본 기준).
 */
import path from 'node:path';
import { gametoraDataUrl, politeJson } from './http';
import { todayKst } from '@uma/data/server-date';
import { stringify, writeFile } from '../util';

export async function collectCourses({ out }: { out?: string }): Promise<void> {
  if (!out) throw new Error('--out <폴더>가 필요합니다');
  for (const name of ['racetracks', 'races']) {
    const url = await gametoraDataUrl(name);
    const data = await politeJson(url);
    writeFile(
      path.join(out, `${name}.json`),
      stringify({ source: url, collectedAt: todayKst(), data }, true),
    );
    console.log(`courses: ${name} → ${out}`);
  }
}
