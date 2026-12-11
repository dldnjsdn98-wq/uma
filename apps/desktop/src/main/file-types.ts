import { extname } from 'node:path';

/**
 * 열기 대화상자로 고른 파일의 MIME 형식(확장자 기준). 브라우저 `<input type=file>`이 주는 `File.type`과
 * 같은 값을 렌더러에 넘겨, 이미지·JSON·ZIP을 `type`으로 거르는 기능이 데스크톱에서도 똑같이 동작하게 한다.
 * 모르는 확장자는 '' (브라우저와 같음).
 */
const TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
};

export function fileTypeOf(name: string): string {
  return TYPES[extname(name).toLowerCase()] ?? '';
}
