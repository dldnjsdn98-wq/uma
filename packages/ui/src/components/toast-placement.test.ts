import { describe, expect, it } from 'vitest';
import { placeToaster, type Box } from './toast-placement.ts';

const vp = { width: 1280, height: 800 };
const box = (left: number, top: number, right: number, bottom: number): Box => ({
  left,
  top,
  right,
  bottom,
});
// 기본 자리: 오른쪽 아래(가장자리 16px), 폭 300·높이 44
const toaster = box(964, 740, 1264, 784);

describe('placeToaster', () => {
  it('겹치는 패널이 없으면 기본 자리', () => {
    expect(placeToaster(toaster, [], vp, 16)).toEqual({ kind: 'default' });
    expect(placeToaster(toaster, [box(420, 96, 860, 500)], vp, 16)).toEqual({ kind: 'default' });
  });

  it('오른쪽 드로어가 열려 있으면 그 왼쪽으로 비킨다', () => {
    const drawer = box(832, 8, 1272, 792);
    expect(placeToaster(toaster, [drawer], vp, 16)).toEqual({ kind: 'left', right: 1280 - 816 });
  });

  it('옆에 자리가 없으면(폰 아래 시트) 패널 위로 올린다', () => {
    const phone = { width: 412, height: 915 };
    const t = box(12, 811, 400, 855);
    const sheet = box(0, 500, 412, 915);
    expect(placeToaster(t, [sheet], phone, 12)).toEqual({ kind: 'above', bottom: 915 - 488 });
  });

  it('위에도 자리가 없으면 화면 위쪽에 붙인다', () => {
    const phone = { width: 412, height: 915 };
    const t = box(12, 811, 400, 855);
    const tall = box(0, 40, 412, 915);
    expect(placeToaster(t, [tall], phone, 12)).toEqual({ kind: 'top', top: 12 });
  });

  it('옆으로 비킨 자리가 다른 패널과 겹치면 다음 후보로 간다', () => {
    const drawer = box(832, 8, 1272, 792);
    const dialog = box(420, 600, 860, 790);
    expect(placeToaster(toaster, [drawer, dialog], vp, 16)).toEqual({ kind: 'top', top: 16 });
  });
});
