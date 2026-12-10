/**
 * 화면 프로필(해상도·비율별 레이아웃). 데이터 파일(profiles/default.json)로 분리해
 * 게임 UI가 바뀌면 코드 수정 없이 갱신한다. 형식: @uma/schema/capture ScreenProfilesFile.
 */
import { ScreenProfilesFile, type ScreenProfile } from '@uma/schema/capture';
import defaultProfiles from '../profiles/default.json' with { type: 'json' };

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
