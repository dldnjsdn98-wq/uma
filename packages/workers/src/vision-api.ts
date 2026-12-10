/**
 * 비전 Worker의 메서드 표(타입만). 진입점은 vision.worker.ts, 메인 쪽은 vision-client.ts.
 */
import type {
  CandidateGroup,
  RgbaImage,
  StitchInput,
  StitchOptions,
  StitchResult,
} from '@uma/vision';
import type { TemplateKind } from './templates.ts';

export interface MatchOwnershipArgs {
  image: RgbaImage;
  kind: TemplateKind;
  /** @uma/assets 폴더의 절대 URL */
  assetBase: string;
}

export interface MatchOwnershipResult {
  /** 좌표는 입력 이미지 기준 */
  groups: CandidateGroup[];
  scale: number;
  keypoints: number;
  /** 이번 요청에서 템플릿을 네트워크로 받았는지(캐시·메모리면 false) */
  templatesDownloaded: boolean;
}

/** 진행률: 엔진 준비 → 템플릿 → 대조(done/total) */
export type VisionProgress =
  { stage: 'engine' } | { stage: 'templates' } | { stage: 'match'; done: number; total: number };

export type VisionApi = {
  matchOwnership(args: MatchOwnershipArgs): MatchOwnershipResult;
  stitch(args: { inputs: StitchInput[]; opts?: StitchOptions }): StitchResult;
  /** 엔진과 템플릿을 미리 읽어 둔다 */
  warmup(args: { assetBase: string; kinds: TemplateKind[] }): { ready: true };
};
