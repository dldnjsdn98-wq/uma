import type { Race, RaceGrade } from '@uma/schema/data';
import type { RacesSource } from '../collect/races';

const GRADES: Record<number, RaceGrade> = {
  100: 'G1',
  200: 'G2',
  300: 'G3',
  400: 'OP',
  700: 'Pre-OP',
};
const TERRAIN: Record<number, Race['terrain']> = { 1: 'turf', 2: 'dirt' };
const DIRECTION: Record<number, Race['direction']> = { 1: 'right', 2: 'left', 4: 'straight' };

export interface RaceAliasesSource {
  items: { id: string; aliases: string[] }[];
}

const slotKey = (s: Race['schedule'][number]) => `${s.year}-${s.month}-${s.half}`;

/** 다른 표기를 붙인다. 없는 레이스, 같은 때 열리는 다른 레이스와 이름이 겹치는 표기는 실패 */
export function addRaceAliases(races: readonly Race[], src: RaceAliasesSource): Race[] {
  const aliases = new Map(src.items.map((x) => [x.id, x.aliases]));
  for (const [id, names] of aliases) {
    const race = races.find((r) => r.id === id);
    if (!race) throw new Error(`race-aliases: 없는 레이스 ${id}`);
    const slots = new Set(race.schedule.map(slotKey));
    const clash = races.find(
      (r) =>
        names.includes(r.nameKo) && (r === race || r.schedule.some((s) => slots.has(slotKey(s)))),
    );
    if (clash) throw new Error(`race-aliases ${id}: ${clash.nameKo}(${clash.id})와 구별할 수 없음`);
  }
  return races.map(({ id, nameKo, nameJa, ...rest }) => ({
    id,
    nameKo,
    nameJa,
    ...(aliases.has(id) ? { aliases: aliases.get(id)! } : {}),
    ...rest,
  }));
}

export interface RacesOutput {
  items: Race[];
  notes: string[];
}

/**
 * GameTora 레이스 스냅숏 → races.json 항목.
 * check:data 규칙: 알 수 없는 코드, 없는 코스(courseKey), 코스와 다른 경기장·거리, 중복 id, 없는 레이스의 일정은 실패.
 */
export function buildRaces(
  src: RacesSource,
  courses: Map<string, { trackId: string; length: number }>,
): RacesOutput {
  const code = <T>(table: Record<number, T>, v: number, what: string, id: number): T => {
    const out = table[v];
    if (out === undefined) throw new Error(`race ${id}: 알 수 없는 ${what} 코드 ${v}`);
    return out;
  };
  const schedule = new Map<number, Race['schedule']>();
  const fans = new Map<number, Pick<Race, 'fansNeeded' | 'fansFirst'>>();
  for (const s of src.instances) {
    const list = schedule.get(s.race) ?? [];
    list.push({ year: s.year, month: s.month, half: s.half });
    schedule.set(s.race, list);
    const first = src.fansFirst[s.fans_gain];
    const row = { fansNeeded: s.fans_needed, ...(first ? { fansFirst: first } : {}) };
    const before = fans.get(s.race);
    if (before && (before.fansNeeded !== row.fansNeeded || before.fansFirst !== row.fansFirst))
      throw new Error(`race ${s.race}: 해마다 팬 수가 다름(일정마다 나눠야 한다)`);
    fans.set(s.race, row);
  }
  const seen = new Set<number>();
  const items = src.races.map((r): Race => {
    if (seen.has(r.id)) throw new Error(`race ${r.id}: 중복 id`);
    seen.add(r.id);
    const courseKey = String(r.course_id);
    const course = courses.get(courseKey);
    if (!course) throw new Error(`race ${r.id}: 없는 코스 ${courseKey}`);
    if (course.trackId !== String(r.track))
      throw new Error(`race ${r.id}: 경기장 ${r.track} ≠ 코스 ${courseKey}의 ${course.trackId}`);
    if (course.length !== r.distance)
      throw new Error(`race ${r.id}: 거리 ${r.distance} ≠ 코스 ${courseKey} 길이 ${course.length}`);
    return {
      id: String(r.id),
      nameKo: r.name_ko,
      nameJa: r.name_ja,
      grade: code(GRADES, r.grade, '등급', r.id),
      trackId: String(r.track),
      courseKey,
      terrain: code(TERRAIN, r.terrain, '주로', r.id),
      distance: r.distance,
      direction: code(DIRECTION, r.direction, '방향', r.id),
      schedule: schedule.get(r.id) ?? [],
      ...fans.get(r.id),
    };
  });
  for (const id of schedule.keys())
    if (!seen.has(id)) throw new Error(`race_instances: 없는 레이스 ${id}`);

  const label = (r: RacesSource['races'][number]) => `${r.name_ko}(${r.id})`;
  const preNar = src.races.filter((r) => r.did_not_exist === 'pre_nar');
  const otherMissing = src.races.filter((r) => r.did_not_exist && r.did_not_exist !== 'pre_nar');
  const enOnly = src.races.filter((r) => r.unreleased_servers?.includes('en'));
  const alts = src.races.filter((r) => r.alts);
  const notes = [
    '한국 서버 출시 여부 표시는 없다(출처에 없음). 일본 서버 기준 목록이다',
    'fansNeeded·fansFirst: 출전에 필요한 팬 수와 1착의 팬 수(보너스 전). 1착의 팬 수는 한국판 표이고 인벤 레이스 DB와 견줬다. 필요한 팬 수는 한국에서 따로 확인하지 못했다',
    'schedule이 빈 항목은 육성 일정 밖 변형(구판·시나리오·스토리용 등)',
    `GameTora 'pre_nar'(지방 레이스 도입 전에는 없던 레이스) ${preNar.length}건: ${preNar.map(label).join(', ')}`,
    ...(otherMissing.length
      ? [
          `GameTora 'did_not_exist' 기타 표시 ${otherMissing.length}건: ${otherMissing.map((r) => `${label(r)} ${r.did_not_exist}`).join(', ')}`,
        ]
      : []),
    `GameTora 영어판 미출시 표시 ${enOnly.length}건: ${enOnly.map(label).join(', ')}`,
    ...(alts.length
      ? [
          `개최 경기장이 해마다 바뀌는 레이스(대체 코스는 이 파일에 없음): ${alts.map(label).join(', ')}`,
        ]
      : []),
  ];
  return { items, notes };
}
