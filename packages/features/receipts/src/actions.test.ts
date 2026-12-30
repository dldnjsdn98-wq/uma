import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import {
  createIdbBackend,
  createMediaStore,
  createMemoryBackend,
  createStorage,
  mediaBlobStore,
  mediaInfoStore,
  mediaThumbStore,
  thumbDimensions,
  type ImageCodec,
  type StorageBackend,
} from '@uma/storage';
import { stitch, toGray, type RgbaImage } from '@uma/vision';
import goldenStitch from '../../../../fixtures/golden/vision-stitch.json';
import { receiptScreens, stitchScenarios } from '../../../../fixtures/vision/synth.mjs';
import {
  addFiles,
  addMedia,
  applyPreset,
  commitReceiptNumber,
  createWork,
  deleteWork,
  ensureActive,
  moveEntry,
  newWork,
  nextReceiptName,
  nudgeCut,
  reconcileReceipts,
  removeEntry,
  setCrop,
  setCut,
  setMode,
  setSkip,
} from './actions.ts';
import { receiptsBackupSlice } from './backup.ts';
import { PRESETS } from './presets.ts';
import { runStitch } from './run-stitch.ts';
import { ENTRIES_MAX, ownerOf, stateStore, worksStore, type Crop, type Work } from './store.ts';
import { removedPixels, type ReceiptsDeps } from './work-store.ts';

// 합성 테스트는 원본 해상도로 엔진을 돌려 몇 초씩 걸린다
vi.setConfig({ testTimeout: 60_000 });

// ─── 테스트용 이미지: 내용 "img:WxH:<키>", 픽셀은 키로 찾는다 ──────────

const pixels = new Map<string, RgbaImage>();
let outSeq = 0;
const keyOf = async (blob: Blob) => /^img:\d+x\d+:(.+)$/.exec(await blob.text())?.[1] ?? '';

function register(key: string, img: RgbaImage, name = `${key}.png`): File {
  pixels.set(key, img);
  return new File([`img:${img.width}x${img.height}:${key}`], name, { type: 'image/png' });
}

const codec: ImageCodec = {
  async analyze(blob, spec) {
    const m = /^img:(\d+)x(\d+)/.exec(await blob.text());
    if (!m) throw new Error('not an image');
    const t = thumbDimensions(Number(m[1]), Number(m[2]), spec);
    return {
      width: Number(m[1]),
      height: Number(m[2]),
      thumb: new Blob([`t:${t.width}x${t.height}`], { type: 'image/webp' }),
    };
  },
};

async function setup(backend: StorageBackend = createMemoryBackend()) {
  const storage = createStorage(backend);
  await storage.register([worksStore, stateStore]);
  const media = createMediaStore(storage, { codec });
  let t = Date.parse('2026-12-10T00:00:00Z');
  const deps: ReceiptsDeps = {
    works: storage.keyed(worksStore),
    state: storage.single(stateStore),
    media,
    async probe(blob) {
      const img = pixels.get(await keyOf(blob));
      if (!img) throw new Error('decode');
      const x = Math.floor(img.width * 0.5);
      const y = Math.floor(img.height * 0.14);
      const o = (y * img.width + x) * 4;
      return { width: img.width, height: img.height, rgb: [...img.data.subarray(o, o + 3)] };
    },
    async decode(blob) {
      const img = pixels.get(await keyOf(blob));
      if (!img) throw new Error('decode');
      return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
    },
    async encode(img) {
      return register(`out${++outSeq}`, img);
    },
    stitch: async (inputs, opts) => stitch(inputs, opts),
    now: () => new Date((t += 1000)),
  };
  return { backend, storage, media, deps };
}

async function mediaResidue(backend: StorageBackend) {
  let n = 0;
  for (const def of [mediaInfoStore, mediaBlobStore, mediaThumbStore])
    n += (await backend.entries(def.name)).length;
  return n;
}

/** 1080×2340, (0.5w, 0.14h)가 초록인 원본 상세 화면 */
function originalScreen(green = true): RgbaImage {
  const w = 1080;
  const h = 2340;
  const data = new Uint8ClampedArray(w * h * 4);
  const o = (Math.floor(h * 0.14) * w + w / 2) * 4;
  data.set(green ? [60, 160, 70, 255] : [200, 200, 200, 255], o);
  return { width: w, height: h, data };
}

// ─── 완료 기준 1: 현행 fixture 세트와 같은 합성 결과 ───────────────────

describe('완료 기준 1: 현행(legacy receipts) 기준값과 같은 합성', () => {
  const golden = goldenStitch as unknown as {
    cases: {
      name: string;
      plan:
        | {
            ok: true;
            order: number[];
            duplicates: { index: number; sameAs: number }[];
            cuts: number[];
            width: number;
            height: number;
          }
        | { ok: false; reason: string };
    }[];
  };

  for (const sc of stitchScenarios()) {
    const g = golden.cases.find((c) => c.name === sc.name)!;
    it(`${sc.name}: 사진을 넣는 순서·자르기 그대로 화면 흐름을 거쳐 같은 결과`, async () => {
      const { deps, media } = await setup();
      const workId = await ensureActive(deps);
      const files = sc.order.map((i, k) =>
        register(`${sc.name}-${i}`, sc.fx.screens[i]!, `${k}.png`),
      );
      const added = await addFiles(deps, workId, files);
      expect(added.added).toBe(files.length);
      const work = (await deps.works.get(workId))!;
      for (const e of work.entries) await setCrop(deps, workId, e.mediaId, sc.fx.crop as Crop);
      const ids = (await deps.works.get(workId))!.entries.map((e) => e.mediaId);

      const r = await runStitch(deps, workId);
      if (g.plan.ok) {
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.result.order.map((id) => ids.indexOf(id))).toEqual(g.plan.order);
        expect(r.result.cuts).toEqual(g.plan.cuts);
        expect(r.result.duplicates.map((id) => ids.indexOf(id))).toEqual(
          g.plan.duplicates.map((d) => d.index),
        );
        expect([r.result.width, r.result.height]).toEqual([g.plan.width, g.plan.height]);
        expect(removedPixels(r.result)).toBe(g.plan.cuts.reduce((a, b) => a + b, 0));
        // 합성본은 media에 PNG로 저장되고 작업이 소유한다
        const info = await media.info(r.result.mediaId);
        expect(info?.owners).toEqual([ownerOf(workId)]);
        expect([info?.width, info?.height]).toEqual([g.plan.width, g.plan.height]);
      } else {
        // 현행이 막은 경우: 같은 이유로 막거나, 이었다면 정답 높이
        if (r.ok) expect(r.result.height).toBe(sc.fx.expectedHeight);
        else expect(r.code).toBe('no-path');
      }
    });
  }

  it('합성 픽셀: 헤더·목록·푸터가 원본과 같다(three-shuffled)', async () => {
    const { deps, media } = await setup();
    const fx = receiptScreens();
    const workId = await ensureActive(deps);
    await addFiles(
      deps,
      workId,
      [2, 0, 1].map((i) => register(`px-${i}`, fx.screens[i]!)),
    );
    for (const e of (await deps.works.get(workId))!.entries)
      await setCrop(deps, workId, e.mediaId, fx.crop as Crop);
    const r = await runStitch(deps, workId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const out = toGray(await deps.decode((await media.get(r.result.mediaId))!));
    const w = 1080;
    const first = toGray(fx.screens[0]!);
    const list = toGray(fx.list);
    expect(out.data.subarray(0, fx.header * w)).toEqual(first.data.subarray(0, fx.header * w));
    const listEnd = fx.header + fx.offsets.at(-1)! + fx.windowHeight;
    expect(out.data.subarray(fx.header * w, listEnd * w)).toEqual(
      list.data.subarray(0, (listEnd - fx.header) * w),
    );
    expect(r.result.resultCrop.top).toBeCloseTo((fx.header / fx.expectedHeight) * 100, 6);
  });
});

// ─── 완료 기준 2: 앱을 닫았다 열어도 복원 ─────────────────────────────

describe('완료 기준 2: 작업 자동 저장·복원', () => {
  async function buildSession(backend: StorageBackend) {
    const { deps } = await setup(backend);
    const fx = receiptScreens();
    const workId = await ensureActive(deps);
    await addFiles(
      deps,
      workId,
      [1, 0, 2].map((i) => register(`re-${i}`, fx.screens[i]!)),
    );
    for (const e of (await deps.works.get(workId))!.entries)
      await setCrop(deps, workId, e.mediaId, fx.crop as Crop);
    const r = await runStitch(deps, workId);
    expect(r.ok).toBe(true);
    await setMode(deps, workId, 'manual');
    await setCut(deps, workId, 0, 480);
    return { workId, before: await deps.works.get(workId) };
  }

  it('같은 저장소를 새로 열면(재시작) 열린 작업·사진·영역·수동 보정이 그대로', async () => {
    const backend = createMemoryBackend();
    const { workId, before } = await buildSession(backend);
    const { deps } = await setup(backend); // 새 실행
    expect(await ensureActive(deps)).toBe(workId);
    const after = await deps.works.get(workId);
    expect(after).toEqual(before);
    expect(after!.mode).toBe('manual');
    expect(after!.cuts).toEqual([480, 500]);
    // 사진도 남아 있어 바로 다시 합칠 수 있다
    const r = await runStitch(deps, workId);
    expect(r.ok && r.result.manual).toEqual([true, true]); // 자동 값이 보정 칸에 채워져 있다
  });

  it('IndexedDB(앱과 같은 저장소)에서도 복원', async () => {
    const name = `receipts-test-${Date.now()}`;
    const { workId, before } = await buildSession(await createIdbBackend(name));
    const { deps, media } = await setup(await createIdbBackend(name));
    expect(await ensureActive(deps)).toBe(workId);
    const after = await deps.works.get(workId);
    expect(after).toEqual(before);
    for (const e of after!.entries) expect(await media.get(e.mediaId)).toBeTruthy();
  });
});

// ─── 작업·사진 관리 ───────────────────────────────────────────────

describe('작업과 사진 소유', () => {
  it('원본 상세 화면(1080×2340 초록 헤더)이면 스킬 목록 프리셋을 자동 적용', async () => {
    const { deps } = await setup();
    const id = await ensureActive(deps);
    await addFiles(deps, id, [
      register('orig', originalScreen(true)),
      register('other', originalScreen(false)),
    ]);
    const [a, b] = (await deps.works.get(id))!.entries;
    expect(a!.crop).toEqual(PRESETS.skills);
    expect(b!.crop).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
    await applyPreset(deps, id, 'factors');
    expect((await deps.works.get(id))!.entries.map((e) => e.crop)).toEqual([
      PRESETS.factors,
      PRESETS.factors,
    ]);
  });

  it('이미지가 아니거나 큰 파일은 거부, 상한을 넘으면 full', async () => {
    const { deps } = await setup();
    const id = await ensureActive(deps);
    const big = new File([new Uint8Array(41 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    const r = await addFiles(deps, id, [new File(['x'], 'a.txt', { type: 'text/plain' }), big]);
    expect(r).toMatchObject({ added: 0, rejected: 1, tooLarge: 1 });
    const many = Array.from({ length: 21 }, (_, i) =>
      register(`m${i}`, { width: 10, height: 10, data: new Uint8ClampedArray(400) }),
    );
    const r2 = await addFiles(deps, id, many);
    expect(r2).toMatchObject({ added: 20, full: 1 });
  });

  it('입력을 바꾸면 결과와 합성본 참조를 지운다', async () => {
    const { deps, media } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    await addFiles(
      deps,
      id,
      fx.screens.map((s, i) => register(`inv-${i}`, s)),
    );
    for (const e of (await deps.works.get(id))!.entries)
      await setCrop(deps, id, e.mediaId, fx.crop as Crop);
    const r = await runStitch(deps, id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const first = (await deps.works.get(id))!.entries[0]!;
    await moveEntry(deps, id, first.mediaId, 1);
    expect((await deps.works.get(id))!.result).toBeNull();
    expect(await media.info(r.result.mediaId)).toBeUndefined();
  });

  it('수동 모드: 자동 결과 순서로 놓고, 제외·보정으로 다시 합친다', async () => {
    const { deps } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    // 같은 사진 하나를 섞는다
    const files = [2, 0, 1].map((i) => register(`man-${i}`, fx.screens[i]!));
    files.push(register('man-dup', fx.screens[0]!));
    await addFiles(deps, id, files);
    for (const e of (await deps.works.get(id))!.entries)
      await setCrop(deps, id, e.mediaId, fx.crop as Crop);
    const auto = await runStitch(deps, id);
    expect(auto.ok && auto.result.duplicates.length).toBe(1);
    await setMode(deps, id, 'manual');
    const w = (await deps.works.get(id))!;
    expect(w.entries.map((e) => e.skip)).toEqual([false, false, false, true]);
    expect(w.cuts).toEqual([500, 500]);
    // 같은 합성이라 결과는 남는다. 그대로 다시 합쳐도 자동과 같은 높이
    expect(w.result?.mediaId).toBe(auto.ok && auto.result.mediaId);
    const again = await runStitch(deps, id);
    expect(again.ok && again.result.height).toBe(fx.expectedHeight);
    await setCut(deps, id, 1, 450);
    const adjusted = await runStitch(deps, id);
    expect(adjusted.ok && adjusted.result.height).toBe(fx.expectedHeight + 50);
    // 제외를 바꾸면 보정은 지워진다(기준이 달라짐)
    await setSkip(deps, id, w.entries[3]!.mediaId, false);
    expect((await deps.works.get(id))!.cuts).toEqual([]);
    const fail = await runStitch(deps, id);
    expect(fail.ok).toBe(false);
    expect(!fail.ok && fail.entries).toHaveLength(2);
    // 자동으로 돌아가면 제외 표시를 지운다(자동은 모든 사진을 쓴다)
    await setSkip(deps, id, w.entries[3]!.mediaId, true);
    await setMode(deps, id, 'auto');
    expect((await deps.works.get(id))!.entries.every((e) => !e.skip)).toBe(true);
  });

  it('시작 때 정리와 사진 넣기가 겹쳐도 막 넣은 사진을 잃지 않는다', async () => {
    const { deps, media } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    const shot = await media.put(register('rc-shot', fx.screens[0]!), { owner: 'screens:y' });
    const [, , r] = await Promise.all([
      addFiles(deps, id, [register('rc-a', fx.screens[1]!)]),
      reconcileReceipts(deps),
      addMedia(deps, id, [shot.id, shot.id]),
      reconcileReceipts(deps),
    ]);
    expect(r.added).toBe(1);
    const w = (await deps.works.get(id))!;
    expect(w.entries).toHaveLength(2);
    for (const e of w.entries) expect((await media.info(e.mediaId))?.owners).toContain(ownerOf(id));
  });

  it('넘겨받은 사진은 retain하고, 빼거나 작업을 지우면 release(다른 소유자의 사진은 남음)', async () => {
    const { deps, media, backend } = await setup();
    const fx = receiptScreens();
    const shot = await media.put(register('scr', fx.screens[0]!), { owner: 'screens:x' });
    const lost = 'missing-id';
    const id = await createWork(deps, { returnTo: '/screens' });
    const r = await addMedia(deps, id, [shot.id, shot.id, lost]);
    expect(r).toMatchObject({ added: 1, rejected: 1 });
    expect((await media.info(shot.id))!.owners.sort()).toEqual([ownerOf(id), 'screens:x'].sort());
    await removeEntry(deps, id, shot.id);
    expect((await media.info(shot.id))!.owners).toEqual(['screens:x']);
    await addMedia(deps, id, [shot.id]);
    await addFiles(deps, id, [register('own', fx.screens[1]!)]);
    await deleteWork(deps, id);
    expect((await media.info(shot.id))!.owners).toEqual(['screens:x']);
    await media.release(shot.id, 'screens:x');
    expect(await mediaResidue(backend)).toBe(0);
  });

  it('새 작업: 지금 작업은 남기고, 빈 독립 작업이면 그대로 쓴다', async () => {
    const { deps } = await setup();
    const a = await ensureActive(deps);
    expect(await newWork(deps)).toBe(a);
    await addFiles(deps, a, [register('nw', originalScreen())]);
    const b = await newWork(deps);
    expect(b).not.toBe(a);
    expect((await deps.state.get()).active).toBe(b);
    expect((await deps.works.list()).length).toBe(2);
    await deleteWork(deps, b);
    expect((await deps.state.get()).active).toBe(a);
  });

  it('PNG 이름 번호는 저장에 성공할 때만 오른다', async () => {
    const { deps } = await setup();
    expect(await nextReceiptName(deps)).toBe('영수증1.png');
    expect(await nextReceiptName(deps)).toBe('영수증1.png');
    await commitReceiptNumber(deps);
    expect(await nextReceiptName(deps)).toBe('영수증2.png');
  });

  it('정리: 작업 없는 참조를 놓고, 사라진 사진 항목을 뺀다', async () => {
    const { deps, media } = await setup();
    const fx = receiptScreens();
    const orphan = await media.put(register('orph', fx.screens[0]!), { owner: 'receipts:gone' });
    const id = await ensureActive(deps);
    await addFiles(deps, id, [register('keep', fx.screens[1]!), register('lose', fx.screens[2]!)]);
    const lose = (await deps.works.get(id))!.entries[1]!.mediaId;
    await media.release(lose, ownerOf(id)); // 끊긴 삭제 흉내
    expect(await reconcileReceipts(deps)).toBe(2);
    expect(await media.info(orphan.id)).toBeUndefined();
    expect((await deps.works.get(id))!.entries).toHaveLength(1);
  });
});

describe('같은 사진·정원(외부 리뷰 6-1)', () => {
  it('같은 파일을 다시 넣어도 먼저 넣은 사진이 지워지지 않는다', async () => {
    const { deps, media } = await setup();
    const file = register('same', originalScreen());
    const id = await ensureActive(deps);
    await addFiles(deps, id, [file]);
    const first = (await deps.works.get(id))!.entries[0]!.mediaId;
    expect(await addFiles(deps, id, [file])).toMatchObject({ added: 1 });
    expect(await media.get(first)).toBeDefined();
    const w = (await deps.works.get(id))!;
    expect(w.entries).toHaveLength(2);
    for (const e of w.entries) expect((await media.info(e.mediaId))?.owners).toEqual([ownerOf(id)]);
  });

  it('동시에 넣다가 정원이 차면 중복이 아니라 정원 초과로 센다', async () => {
    const { deps, media } = await setup();
    const id = await ensureActive(deps);
    const file = (i: number) => register(`cap-${i}`, originalScreen());
    await addFiles(
      deps,
      id,
      Array.from({ length: ENTRIES_MAX - 1 }, (_, i) => file(i)),
    );
    const results = await Promise.all([
      addFiles(deps, id, [file(100)]),
      addFiles(deps, id, [file(101)]),
    ]);
    expect(results.map((r) => [r.added, r.full, r.duplicate]).sort()).toEqual([
      [0, 1, 0],
      [1, 0, 0],
    ]);
    expect(await media.list()).toHaveLength(ENTRIES_MAX);
  });
});

describe('백업', () => {
  it('왕복: 작업·사진·합성본·번호가 돌아오고, 다른 기능 참조는 건드리지 않는다', async () => {
    const a = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(a.deps);
    await addFiles(
      a.deps,
      id,
      fx.screens.map((s, i) => register(`bk-${i}`, s)),
    );
    for (const e of (await a.deps.works.get(id))!.entries)
      await setCrop(a.deps, id, e.mediaId, fx.crop as Crop);
    expect((await runStitch(a.deps, id)).ok).toBe(true);
    await commitReceiptNumber(a.deps);
    const slice = receiptsBackupSlice(() => a.deps);
    const payload = await slice.export();
    expect(payload.media).toHaveLength(4);

    const b = await setup();
    const other = await b.media.put(register('keep-b', fx.screens[0]!), { owner: 'screens:z' });
    await b.media.retain(other.id, 'receipts:old');
    const sliceB = receiptsBackupSlice(() => b.deps);
    await sliceB.validate!(payload);
    await sliceB.import(payload);
    expect(await b.deps.works.get(id)).toEqual(await a.deps.works.get(id));
    expect((await b.deps.state.get()).receiptNumber).toBe(1);
    expect((await b.deps.state.get()).active).toBe(id);
    expect((await b.media.info(other.id))!.owners).toEqual(['screens:z']);
  });

  it('사라진 사진이 있는 작업은 그 사진만 빼고 백업하고, 되돌릴 수 있다', async () => {
    const { deps, media } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    await addFiles(
      deps,
      id,
      fx.screens.map((s, i) => register(`lost-${i}`, s)),
    );
    for (const e of (await deps.works.get(id))!.entries)
      await setCrop(deps, id, e.mediaId, fx.crop as Crop);
    expect((await runStitch(deps, id)).ok).toBe(true);
    const before = (await deps.works.get(id))!;
    await media.release(before.entries[2]!.mediaId, ownerOf(id)); // 사진만 사라진 상태

    const slice = receiptsBackupSlice(() => deps);
    const payload = await slice.export();
    // 사진 구성이 달라졌으니 합성본도 무효다(앱 시작 때 정리와 같은 규칙). 안 쓰는 사진은 담지 않는다
    expect(payload.media).toHaveLength(2);
    expect(await deps.works.get(id)).toEqual(before); // 백업은 원래 작업을 고치지 않는다

    const b = await setup();
    const sliceB = receiptsBackupSlice(() => b.deps);
    await sliceB.validate!(payload);
    await sliceB.import(payload);
    const restored = (await b.deps.works.get(id))!;
    expect(restored.entries).toEqual(before.entries.slice(0, 2));
    expect(restored.result).toBeNull();
  });

  it('백업하는 동안 지운 작업은 빈 작업으로 남지 않는다', async () => {
    const { deps } = await setup();
    const fx = receiptScreens();
    const [a, b] = [await createWork(deps), await createWork(deps)];
    await addFiles(deps, a, [register('del-a', fx.screens[0]!)]);
    await addFiles(deps, b, [register('del-b', fx.screens[1]!)]);
    const get = deps.media.get;
    let deleting: Promise<void> | undefined;
    vi.spyOn(deps.media, 'get').mockImplementation((mid) => {
      deleting ??= deleteWork(deps, b);
      return get(mid);
    });
    const payload = await receiptsBackupSlice(() => deps).export();
    await deleting;
    const { works } = payload.data as { works: { id: string; value: Work }[] };
    expect(works.find((w) => w.id === a)?.value.entries).toHaveLength(1);
    for (const w of works) expect(w.value.entries).toHaveLength(1);
  });

  it('합성본만 사라졌으면 사진과 영역은 그대로 백업한다', async () => {
    const { deps, media } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    await addFiles(
      deps,
      id,
      fx.screens.map((s, i) => register(`comp-${i}`, s)),
    );
    for (const e of (await deps.works.get(id))!.entries)
      await setCrop(deps, id, e.mediaId, fx.crop as Crop);
    expect((await runStitch(deps, id)).ok).toBe(true);
    await setMode(deps, id, 'manual');
    const before = (await deps.works.get(id))!;
    await media.release(before.result!.mediaId, ownerOf(id));
    const payload = await receiptsBackupSlice(() => deps).export();
    expect(payload.media).toHaveLength(3);
    expect((payload.data as { works: unknown[] }).works).toEqual([
      { id, value: { ...before, result: null } },
    ]);
  });

  describe('복원 실패', () => {
    /** 옛 작업 둘(w1은 백업에도 있는 id)이 있는 저장소와, w1·w2를 담은 백업 */
    async function restoring() {
      const from = await setup();
      const fx = receiptScreens();
      const w1 = await createWork(from.deps);
      await addFiles(from.deps, w1, [register('rs-1', fx.screens[0]!)]);
      const w2 = await createWork(from.deps);
      await addFiles(from.deps, w2, [
        register('rs-2', fx.screens[1]!),
        register('rs-bad', fx.screens[2]!),
      ]);
      const payload = await receiptsBackupSlice(() => from.deps).export();

      const to = await setup();
      await to.deps.works.put(w1, { ...(await from.deps.works.get(w1))!, entries: [] });
      await addFiles(to.deps, w1, [register('rs-old1', fx.screens[1]!)]);
      const old = await createWork(to.deps);
      await addFiles(to.deps, old, [register('rs-old2', fx.screens[2]!)]);
      const dump = async () => ({
        works: await to.deps.works.list(),
        state: await to.deps.state.get(),
        media: await to.media.list(),
      });
      return { to, w1, w2, old, payload, dump, slice: receiptsBackupSlice(() => to.deps) };
    }

    it('사진 하나라도 넣지 못하면 오류를 내고 옛 작업·사진을 그대로 둔다', async () => {
      const { payload, dump, slice } = await restoring();
      const before = await dump();
      const bad = payload.media!.at(-1)!;
      bad.blob = new Blob(['깨진 사진'], { type: 'image/png' });
      await expect(slice.import(payload)).rejects.toThrow('복원하지 못했습니다');
      expect(await dump()).toEqual(before);
    });

    it('작업을 쓰지 못해도 오류를 내고, 백업에 없는 옛 작업과 그 사진은 남는다', async () => {
      const { to, w2, old, payload, slice } = await restoring();
      const kept = (await to.deps.works.get(old))!;
      const put = to.deps.works.put;
      vi.spyOn(to.deps.works, 'put').mockImplementation(async (id, v) => {
        if (id === w2) throw new Error('저장 공간 부족');
        return put(id, v);
      });
      await expect(slice.import(payload)).rejects.toThrow('저장 공간 부족');
      expect(await to.deps.works.get(old)).toEqual(kept);
      expect(await to.media.get(kept.entries[0]!.mediaId)).toBeDefined();
    });

    it('성공하면 백업에 없는 작업과 더 쓰지 않는 사진을 정리한다', async () => {
      const { to, w1, w2, payload, slice } = await restoring();
      await slice.import(payload);
      const works = await to.deps.works.list();
      expect(works.map((w) => w.id).sort()).toEqual([w1, w2].sort());
      const used = works.flatMap((w) => w.value.entries.map((e) => e.mediaId)).sort();
      expect((await to.media.list()).map((i) => i.id).sort()).toEqual(used);
      expect((await to.deps.state.get()).active).toBe(w2);
    });
  });

  it('사진이 빠진 백업·모르는 버전은 거부', async () => {
    const { deps } = await setup();
    const slice = receiptsBackupSlice(() => deps);
    const id = await ensureActive(deps);
    await addFiles(deps, id, [register('v', originalScreen())]);
    const payload = await slice.export();
    await expect(slice.validate!({ ...payload, media: [] })).rejects.toThrow('사진이 없습니다');
    await expect(slice.validate!({ ...payload, version: 2 })).rejects.toThrow('v2');
  });
});

describe('동시 입력', () => {
  it('영역을 고치고 저장이 끝나기 전에 합쳐도 고친 영역으로 합친다', async () => {
    const { deps } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    await addFiles(deps, id, [register('q-0', fx.screens[0]!), register('q-1', fx.screens[1]!)]);
    const ids = (await deps.works.get(id))!.entries.map((e) => e.mediaId);
    const engine = vi.spyOn(deps, 'stitch');
    const saves = ids.map((mid) => setCrop(deps, id, mid, fx.crop as Crop)); // 기다리지 않는다
    expect((await runStitch(deps, id)).ok).toBe(true);
    expect(engine.mock.calls[0]![0].map((i) => i.crop)).toEqual([fx.crop, fx.crop]);
    await Promise.all(saves);
  });

  it('사진 구성이 바뀌는 중에 누른 이음매 −/+는 0부터 세지 않는다', async () => {
    const { deps } = await setup();
    const fx = receiptScreens();
    const id = await ensureActive(deps);
    await addFiles(deps, id, [register('n-0', fx.screens[0]!), register('n-1', fx.screens[1]!)]);
    await setMode(deps, id, 'manual');
    await setCut(deps, id, 0, 500);
    const shown = { id, value: (await deps.works.get(id))! };
    await Promise.all([
      setCrop(deps, id, shown.value.entries[0]!.mediaId, { top: 5 }),
      nudgeCut(deps, shown, 0, 1),
    ]);
    // 영역이 바뀌어 보정이 비워졌다: 다시 자동으로 찾는다
    expect((await deps.works.get(id))!.cuts[0] ?? null).toBeNull();
  });

  it('여러 칸을 저장이 끝나기 전에 고쳐도 서로 덮어쓰지 않는다', async () => {
    const { deps } = await setup();
    const id = await ensureActive(deps);
    await addFiles(deps, id, [register('race', originalScreen(false))]);
    const mid = (await deps.works.get(id))!.entries[0]!.mediaId;
    await Promise.all([
      setCrop(deps, id, mid, { top: 17.44 }),
      setCrop(deps, id, mid, { bottom: 12.79 }),
      setCrop(deps, id, mid, { left: 1 }),
    ]);
    expect((await deps.works.get(id))!.entries[0]!.crop).toEqual({
      top: 17.44,
      bottom: 12.79,
      left: 1,
      right: 0,
    });
  });
});

describe('넘겨받은 작업의 평가 개체 이름(RCP-01)', () => {
  it('돌아갈 경로가 있을 때만 연결하고, 이름은 다듬어 저장한다', async () => {
    const { linkFor } = await import('./actions.ts');
    expect(linkFor(undefined, '개체 1')).toBeNull();
    expect(linkFor('/factors/draft')).toEqual({ returnTo: '/factors/draft' });
    expect(linkFor('/factors/draft', '   ')).toEqual({ returnTo: '/factors/draft' });
    expect(linkFor('/factors/draft', ' 개체 1 ')).toEqual({
      returnTo: '/factors/draft',
      individualName: '개체 1',
    });
    expect(linkFor('/x', 'ㄱ'.repeat(200))!.individualName).toHaveLength(120);
  });

  it('이름이 있는 작업도, 이름 필드가 없는 예전 작업도 그대로 읽힌다', async () => {
    const backend = createMemoryBackend();
    const a = await setup(backend);
    const named = await createWork(a.deps, {
      returnTo: '/factors/draft',
      individualName: '개체 1',
    });
    const old = await createWork(a.deps, { returnTo: '/screens' });
    const b = await setup(backend);
    expect((await b.deps.works.get(named))!.link).toEqual({
      returnTo: '/factors/draft',
      individualName: '개체 1',
    });
    expect((await b.deps.works.get(old))!.link).toEqual({ returnTo: '/screens' });
  });
});
