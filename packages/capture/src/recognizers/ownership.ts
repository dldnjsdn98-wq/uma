/**
 * 보유 우마무스메(CAP-03)·서포트 카드 + 돌파(CAP-04) 인식기.
 *
 * - 스크롤 추적으로 목록 좌표(내용 좌표)를 유지하고, 새로 드러난 부분만 ORB 대조한다(이미 찾은 카드는 다시 계산하지 않음).
 * - 같은 자리(위치 추적) 또는 같은 대표 id면 같은 후보로 합친다(중복 제거).
 * - 서포트는 보이는 카드마다 돌파 표시를 읽어 다수결로 정한다. 상세 화면이면 그림 대조 + 돌파로 교차 확인한다.
 * - 스크롤 추정이 실패하면 새 구간으로 보고 보이는 목록 전체를 다시 대조한다(id로 중복 제거).
 *
 * 역할: 후보·점수·돌파 표 candidates.ts, 목록 화면 card-list.ts(줄 맞춤 row-align.ts),
 * 상세 화면 support-detail.ts(칭호·이름 판독 detail-name.ts).
 */
import type { ScreenRecognizer } from '../registry.ts';
import { createCandidateStore, type OwnershipTarget } from './candidates.ts';
import { createCardListReader } from './card-list.ts';
import { createSupportDetailReader } from './support-detail.ts';

/** 육성 인식기 training-start.ts(T15)가 여기서 가져다 쓴다 */
export { alternativesOf } from './candidates.ts';

export function ownershipRecognizer(target: OwnershipTarget): ScreenRecognizer {
  const store = createCandidateStore(target);
  const list = createCardListReader(store);
  const detail = createSupportDetailReader(store);
  return {
    id: `ownership:${target}`,
    kinds: target === 'cards' ? ['owned-cards'] : ['support-list', 'support-detail'],
    recognize: (frame, ctx) =>
      frame.info.kind === 'support-detail' ? detail(frame, ctx) : list(frame, ctx),
    finish: (at) => (store.all.length ? [{ type: 'list-end', at, target }] : []),
  };
}
