import { signal } from '@preact/signals';

/** 이번에 켠 뒤 값을 받은 육성 기록. 아직이거나 연 육성이 없으면 null(저장된 값은 늦은 값이다) */
export const liveRun = signal<string | null>(null);
/** 앱을 켠 직후: 이어서 할 육성 기록을 아직 여는 중이다. 저장된 값이 그 육성의 것인지 모른다 */
export const opening = signal(false);
