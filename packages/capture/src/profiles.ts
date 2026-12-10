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
  cache ??= ScreenProfilesFile.parse(defaultProfiles).profiles;
  return cache;
}

let phoneCache: readonly ScreenProfile[] | null = null;

/**
 * 폰 화면 프로필 틀(T19, profiles/phone.json): 18:9·20:9·21:9 세로 화면. 19.5:9는 기본 프로필(portrait-tall)에 있다.
 * 안드로이드 캡처는 `[...loadScreenProfiles(), ...loadPhoneProfiles()]`로 넘긴다(가장 가까운 비율이 고른다).
 */
export function loadPhoneProfiles(): readonly ScreenProfile[] {
  phoneCache ??= ScreenProfilesFile.parse(phoneProfiles).profiles;
  return phoneCache;
}
