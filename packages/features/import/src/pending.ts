import { signal } from '@preact/signals';

/** 다른 기능이 넘긴 사진(media id). 보관함(T10) media API가 생기면 화면에서 읽는다 */
export const pendingMedia = signal<string[]>([]);
