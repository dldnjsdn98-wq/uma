import type { RecognitionEvent } from '@uma/schema/capture';
import { majorityVote, regionSignature, signatureDiff } from '@uma/vision';
import type { ScreenRecognizer } from '../registry.ts';
import {
  AGREE,
  contentKey,
  COVER_LINE,
  covered,
  MAX_TEXT_READS,
  NEW_TEXT,
  readRegion,
  region,
  voteKey,
} from './training-region.ts';

/** 힌트 획득 문구(TRN-03). 문구가 바뀌면(연달아 두 개) 새 key */
export function trainingHintRecognizer(): ScreenRecognizer {
  let segment = 0;
  let sig0: Uint8Array | null = null;
  let reads: string[] = [];
  let tries = 0;
  let last = '';
  const reset = () => {
    segment++;
    sig0 = null;
    reads = [];
    tries = 0;
  };
  return {
    id: 'training:hint',
    kinds: ['training-hint'],
    async recognize(frame, ctx) {
      if (frame.kindChanged) reset();
      const rect = region(frame, 'hint');
      if (!rect || covered(frame, rect, COVER_LINE)) return [];
      const v0 = majorityVote(reads, voteKey);
      // 정했거나 끝내 못 정한 문구는 다시 읽지 않고, 다음 문구로 바뀌었는지만 본다(D319)
      if ((v0.votes >= AGREE && !v0.conflict) || tries >= MAX_TEXT_READS) {
        const img = await ctx.analyzer.crop(frame.info.id, rect, 4096);
        if (!sig0 || signatureDiff(regionSignature(img), sig0) <= NEW_TEXT) return [];
        reset();
      }
      const r = await readRegion(frame, ctx, rect, { latin: true });
      if (sig0 && signatureDiff(r.sig, sig0) > NEW_TEXT) reset();
      sig0 ??= r.sig;
      tries++;
      if (r.text) reads.push(r.text);
      const v = majorityVote(reads, voteKey);
      if (!v.value) return [];
      const e: RecognitionEvent = {
        type: 'training-hint',
        at: frame.at,
        key: `n${segment}`,
        text: v.value,
        raw: v.tally.map((t) => t.value),
        votes: { text: v.votes, total: v.total },
      };
      const s = contentKey(e);
      if (s === last) return [];
      last = s;
      ctx.debug?.(
        `UmaCapture hint key=${e.key} text_len=${v.value.length} votes=${v.votes}/${v.total}`,
      );
      return [e];
    },
  };
}
