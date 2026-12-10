/**
 * 스킬 도감이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-skills/selectors`만 import).
 * 바꾸려면 이 화면에서 사용자가 지정한다(쓰기 intent는 아직 없음).
 */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { prefsStore } from './store.ts';

const prefs = persisted(prefsStore);

/** 북마크한 스킬 id */
export const skillBookmarks = computed<ReadonlySet<string>>(
  () => new Set(prefs.value.value.bookmarks),
);
/** 필수로 지정한 스킬 id(SKL-03: 덱 추천 사전식 최우선 등에 쓰인다) */
export const requiredSkills = computed<ReadonlySet<string>>(
  () => new Set(prefs.value.value.required),
);
