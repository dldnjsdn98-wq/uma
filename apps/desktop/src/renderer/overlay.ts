import { createElectronPlatform } from '@uma/platform';
import { mountTrainingOverlay } from '@uma/feature-training/overlay';

/** 오버레이 창(T15): 육성 도우미 요약만 그린다. 다리가 없으면(브라우저로 연 경우) 아무것도 하지 않는다 */
const bridge = window.umaDesktop;
const root = document.getElementById('overlay');
if (bridge && root && location.hash === '#training')
  mountTrainingOverlay(root, createElectronPlatform(bridge));
