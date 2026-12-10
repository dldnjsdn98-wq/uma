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

/**
 * 앱이 함께 내보내는 엔진의 라이선스(설정 > 정보에 표시). path는 ASSET_BASE 기준(tools/vite-static).
 * tesseract 학습 데이터(tessdata, kor)는 Apache-2.0으로 엔진과 같은 라이선스 문서를 쓴다.
 */
export const ENGINE_LICENSES: readonly { name: string; license: string; path: string }[] = [
  { name: 'OpenCV.js', license: 'Apache-2.0', path: 'licenses/opencv-js.txt' },
  { name: 'tesseract.js', license: 'Apache-2.0', path: 'licenses/tesseract-js.txt' },
  {
    name: 'Tesseract 엔진·한국어 학습 데이터',
    license: 'Apache-2.0',
    path: 'licenses/tesseract-core.txt',
  },
];
