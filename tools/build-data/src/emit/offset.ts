/** 한·일 격차 모델 */
import * as S from '@uma/schema/data';
import type { KrJpOffsetModel } from '@uma/schema/data';
import { fitKrJpOffset } from '../steps/offset';
import { GT, type BuildContext } from './context';

export function emitOffset({ emit }: BuildContext, releases: any): KrJpOffsetModel {
  const pairs = [...releases.cards, ...releases.supports]
    .filter((r: any) => r.jp && r.kr)
    .map((r: any) => ({ jp: r.jp, kr: r.kr }));
  const fitted = fitKrJpOffset(pairs);
  const model: KrJpOffsetModel = {
    schemaVersion: 1,
    meta: {
      sources: [
        {
          name: `${GT} 카드·서포트 출시일(일본/한국)`,
          url: 'https://gametora.com/ko/umamusume',
          checkedAt: releases.collectedAt,
        },
      ],
      notes: [
        `근거 쌍 ${pairs.length}개(육성 카드 + 서포트 카드). 사용자 보정은 런타임에서 기준점을 추가해 적용한다.`,
      ],
    },
    ...fitted,
  };
  emit('kr-jp-offset.json', S.KrJpOffsetModel, model, {
    pretty: true,
    items: model.anchors.length,
  });
  return model;
}
