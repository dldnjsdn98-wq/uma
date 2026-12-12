import { navigate, persisted } from '@uma/runtime';
import { tourStore } from './tour.ts';
import { TourCard } from './TourCard.tsx';

const tour = persisted(tourStore);

/** 처음 실행이면 둘러보기를 보인다. 닫거나 끝까지 보면 다시 나오지 않는다 */
export function FirstRunTour() {
  if (!tour.loaded.value || tour.value.value.seen) return null;
  return <TourCard onGo={(route) => navigate(route)} onDone={() => void markTourSeen(true)} />;
}

/** 설정의 "다시 보기"(false)와 닫기(true) */
export const markTourSeen = (seen: boolean) => tour.set({ seen }).catch(() => {});
