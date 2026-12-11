/**
 * GOAL-03 스킬 효과 수치(휴리스틱 SkillValuator용).
 * 확보: skills/details.json의 효과 종류(type)·값·기본 지속시간(GameTora 스킬 데이터), margins/{courseKey}.json(u-tools 실측 마신차, collect utools-margins).
 * 미확보: 효과 type 코드 → 의미 사전(공식 자료 없음, GameTora static/skill_effect_values는 값 목록만).
 * 이 골격은 GameTora static 사전 2종을 --out에 받는다.
 */
import path from 'node:path';
import { gametoraDataUrl, politeJson } from './http';
import { todayKst } from '@uma/data/server-date';
import { stringify, writeFile } from '../util';

export async function collectSkillEffects({ out }: { out?: string }): Promise<void> {
  if (!out) throw new Error('--out <폴더>가 필요합니다');
  for (const name of [
    'static/skill_effect_values',
    'static/skill_conditions',
    'static/skill_condition_values',
  ]) {
    const url = await gametoraDataUrl(name);
    const data = await politeJson(url);
    writeFile(
      path.join(out, `${name.replace('/', '-')}.json`),
      stringify({ source: url, collectedAt: todayKst(), data }, true),
    );
    console.log(`skill-effects: ${name} → ${out}`);
  }
}
