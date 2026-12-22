import type { ScreenEntry } from './store.ts';

const KST = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export const kstLabel = (iso: string) => KST.format(new Date(iso));
/** 이름이 없으면 추가 시각을 보인다 */
export const titleOf = (e: ScreenEntry) => e.value.name || kstLabel(e.value.createdAt);
export const sizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.ceil(bytes / 1024)}KB`;
