/** collect 명령 옵션(순환 import를 피하려고 분리) */
export interface CollectOptions {
  out?: string;
  raw?: string;
  /** training-events 출처: 'inven'(기본, 출력 sources/training-events-kr) */
  source?: string;
  refresh?: boolean;
  refreshAll?: boolean;
  offline?: boolean;
  /** future-sheet: 미래시 계산기 xlsx 경로(T14) */
  src?: string;
}
