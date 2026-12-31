/**
 * 합성 화면에 한글을 그려 인식하는 시험이 함께 쓰는 글꼴 확인.
 * 합성 화면은 WenQuanYi Zen Hei로 그리고 정확도 기준도 이 글꼴로 정했다. 다른 글꼴이면 수치가 달라진다
 * (나눔고딕은 힌트 문구 읽기가 6개 중 3개로 떨어진다, D125).
 */
import { execSync } from 'node:child_process';

const PACKAGE = 'fonts-wqy-zenhei';

function detect(): boolean {
  try {
    return execSync('fc-list :lang=ko', { encoding: 'utf8' }).trim().length > 0;
  } catch {
    return false;
  }
}

/** 한글 글꼴이 있는지. 없으면 이 컴퓨터에서는 시험을 건너뛴다 */
export const hasKoreanFont = detect();

// CI에서 조용히 건너뛰면 깨진 것을 놓친다. 글꼴이 없으면 실패시킨다
if (!hasKoreanFont && process.env.CI)
  throw new Error(`CI에 한글 글꼴이 없어 인식 시험을 돌릴 수 없습니다. ${PACKAGE}를 설치하세요`);
