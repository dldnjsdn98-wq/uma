/// <reference lib="webworker" />
/** 가계도 탐색 Worker(T09). 앱 전체에서 하나를 재사용한다. */
import { exposeWorker } from './expose.ts';
import { runBatch, runSearch } from './planner-engine.ts';

exposeWorker(
  { search: runSearch, batch: runBatch },
  self as unknown as Parameters<typeof exposeWorker>[1],
);
