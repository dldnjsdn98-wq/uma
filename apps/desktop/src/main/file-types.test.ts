import { describe, expect, it } from 'vitest';
import { fileTypeOf } from './file-types.ts';

describe('열기 대화상자 파일 형식', () => {
  it('확장자로 브라우저와 같은 MIME 형식을 준다(대소문자 무시)', () => {
    expect(fileTypeOf('shot.PNG')).toBe('image/png');
    expect(fileTypeOf('a.jpeg')).toBe('image/jpeg');
    expect(fileTypeOf('보유목록.json')).toBe('application/json');
    expect(fileTypeOf('인자공방-백업.zip')).toBe('application/zip');
    expect(fileTypeOf('rec.webm')).toBe('video/webm');
    expect(fileTypeOf('shot.avif')).toBe('image/avif');
    expect(fileTypeOf('rec.mov')).toBe('video/quicktime');
  });
  it('모르는 확장자는 빈 문자열', () => {
    expect(fileTypeOf('note')).toBe('');
    expect(fileTypeOf('x.exe')).toBe('');
  });
});
