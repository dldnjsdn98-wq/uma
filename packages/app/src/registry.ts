import type { FeatureModule } from '@uma/schema';
import shell from '@uma/feature-shell';
import collection from '@uma/feature-collection';
import uiGallery from '@uma/feature-ui-gallery';
import future from '@uma/feature-future';
import importFeature from '@uma/feature-import';
import screens from '@uma/feature-screens';
import receipts from '@uma/feature-receipts';
import skills from '@uma/feature-skills';
import goal from '@uma/feature-goal';
import factors from '@uma/feature-factors';
import deck from '@uma/feature-deck';
import planner from '@uma/feature-planner';
import skillBudget from '@uma/feature-skill-budget';
import stamina from '@uma/feature-stamina';
import guides from '@uma/feature-guides';
import runners from '@uma/feature-runners';
import training from '@uma/feature-training';
import home from '@uma/feature-home';

/**
 * 기능 등록표. 새 기능은 여기에 한 줄 추가하면 메뉴·라우트·저장소·intent·백업이 붙는다.
 * 순서는 각 기능의 order로 정해진다(여기 순서는 상관없음).
 */
export const registry: readonly FeatureModule[] = [
  uiGallery, // 디자인 시스템 갤러리(개발용, #/ui-gallery). preview라 '인식 진단'을 켜야 열린다
  shell,
  home,
  collection,
  importFeature,
  screens,
  receipts,
  skills,
  goal,
  factors,
  deck,
  planner,
  guides,
  runners,
  future,
  training,
  skillBudget,
  stamina,
];
