/**
 * 화면 프로필(해상도·비율별 레이아웃). 데이터 파일(profiles/default.json)로 분리해
 * 게임 UI가 바뀌면 코드 수정 없이 갱신한다. 형식: @uma/schema/capture ScreenProfilesFile.
 */
import { ScreenProfilesFile, type ScreenProfile } from '@uma/schema/capture';
import defaultProfiles from '../profiles/default.json' with { type: 'json' };
import phoneProfiles from '../profiles/phone.json' with { type: 'json' };

let cache: readonly ScreenProfile[] | null = null;

/**
 * 프로필을 읽어 검증한다. raw를 주면 그것을(사용자·테스트 프로필), 없으면 앱에 들어 있는 기본 프로필.
 * 형식이 틀리면 예외(zod 오류).
 */
export function loadScreenProfiles(raw?: unknown): readonly ScreenProfile[] {
  if (raw !== undefined) return ScreenProfilesFile.parse(raw).profiles;
  // 앱 기본 = default.json + phone.json(T19, 폰 비율·폰 육성 화면 추정치)
  cache ??= mergeProfiles(ScreenProfilesFile.parse(defaultProfiles).profiles, loadPhoneProfiles());
  return cache;
}

/**
 * 프로필 합치기: 같은 id면 base에 없는 화면 종류만 더하고(base가 이긴다), 새 id는 뒤에 붙인다.
 * 폰 화면 추정치(phone.json)가 PC·폰 기준 프로필(default.json)을 덮어쓰지 않게 한다.
 */
export function mergeProfiles(
  base: readonly ScreenProfile[],
  extra: readonly ScreenProfile[],
): ScreenProfile[] {
  const out = base.map((p) => ({ ...p, screens: [...p.screens] }));
  for (const e of extra) {
    const same = out.find((p) => p.id === e.id);
    if (!same) {
      out.push({ ...e, screens: [...e.screens] });
      continue;
    }
    const kinds = new Set(same.screens.map((s) => s.kind));
    same.screens.push(...e.screens.filter((s) => !kinds.has(s.kind)));
  }
  return out;
}

let phoneCache: readonly ScreenProfile[] | null = null;

/**
 * 폰 화면 프로필(T19, profiles/phone.json, 좌표는 실기기 보정 전 추정치): 18:9·20:9·21:9 세로 화면 전체와
 * 19.5:9(portrait-tall)의 육성 화면(training-*). loadScreenProfiles()가 이미 합쳐 주므로 보통은 따로 부르지 않는다.
 */
export function loadPhoneProfiles(): readonly ScreenProfile[] {
  phoneCache ??= ScreenProfilesFile.parse(phoneProfiles).profiles;
  return phoneCache;
}
