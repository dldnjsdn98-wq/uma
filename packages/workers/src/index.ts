/**
 * @uma/workers — Worker 요청 프로토콜(요청 id·진행률·취소·오류), 재사용 풀, 템플릿 캐시.
 * 비전 Worker는 '@uma/workers/vision', OCR은 '@uma/workers/ocr'에서 쓴다(무거운 의존성 분리).
 */
export * from './protocol.ts';
export { exposeWorker, type Handlers } from './expose.ts';
export {
  createWorkerClient,
  type CallOptions,
  type ClientOptions,
  type WorkerClient,
} from './client.ts';
export { createPool, pool, disposePool, type WorkerPool } from './pool.ts';
export {
  cacheStorageBinCache,
  createTemplateLoader,
  type BinCache,
  type LoadedTemplates,
  type TemplateKind,
  type TemplateLoader,
  type TemplateLoaderOptions,
} from './templates.ts';
