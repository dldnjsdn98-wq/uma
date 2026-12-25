/** 공략 파일 → 화면에 보이는 칸 */
import type { GuideDeckPreset, GuideFile, GuideGroup, GuideRunner } from '@uma/schema/data';

/** 화면에 보이는 공략 한 칸: 주자 공략, 또는 주자 한정 없는 각질 공략(그룹) */
export interface GuideItem {
  /** '{guideKey}:{cardId}' 또는 '{guideKey}:group-{groupId}' */
  id: string;
  guide: GuideFile;
  group: GuideGroup;
  runner: GuideRunner | null;
  /** 주자 편성 + 그룹(각질 공통) 편성 */
  presets: GuideDeckPreset[];
}

/** 공략 파일들 → 화면 항목(파일 순서, 그 안에서 주자 순서 → 주자 없는 그룹) */
export function guideItems(guides: readonly GuideFile[]): GuideItem[] {
  const out: GuideItem[] = [];
  for (const guide of guides) {
    const byId = new Map(guide.groups.map((g) => [g.id, g]));
    for (const runner of guide.runners) {
      const group = byId.get(runner.group);
      if (!group) continue; // 스키마가 막지만 방어
      out.push({
        id: `${guide.key}:${runner.cardId}`,
        guide,
        group,
        runner,
        presets: [...runner.presets, ...group.presets],
      });
    }
    const withRunner = new Set(guide.runners.map((r) => r.group));
    for (const group of guide.groups) {
      if (withRunner.has(group.id)) continue;
      out.push({
        id: `${guide.key}:group-${group.id}`,
        guide,
        group,
        runner: null,
        presets: group.presets,
      });
    }
  }
  return out;
}
