import { signal } from '@preact/signals';

/** 이번에 켠 뒤 값을 받은 육성 기록. 아직이거나 연 육성이 없으면 null(저장된 값은 늦은 값이다) */
export const liveRun = signal<string | null>(null);
