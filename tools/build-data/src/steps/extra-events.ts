/** 인벤에 없는 선택지 없는 이벤트 보충(sources/training-events-extra.json, D192) */
import { z } from 'zod';
import { SourceRef, type TrainingEventsFile } from '@uma/schema/data';
import { normalizeEvents } from '../collect/inven/normalize';

export const ExtraEvent = z
  .object({
    kind: z.enum(['chara', 'support']),
    ownerId: z.string().regex(/^\d+$/),
    /** 차례대로 일어나는 이벤트는 인벤처럼 앞에 ①②…를 붙인다 */
    nameKo: z.string().min(1),
    /** 받는 것. 인벤 문구 그대로("모든 파라미터+5"). 스킬은 "중반 달인{202792} 힌트 LV+3" */
    rewards: z.array(z.string().min(1)).min(1),
    source: SourceRef.required({ url: true, checkedAt: true }),
    reason: z.string().min(1),
  })
  .strict();
export type ExtraEvent = z.infer<typeof ExtraEvent>;
export const ExtraEventsSource = z
  .object({ note: z.string(), items: z.array(ExtraEvent) })
  .strict();

/** 이름{id} → 인벤의 스킬 링크 */
const skillLink = (line: string): string =>
  line.replace(/^(.+)\{(\d+)\}/, '<a data-uma-skill-code="$2">$1</a>');

/** 띄어쓰기·문장부호·앞의 단계 번호만 다른 제목은 같은 이벤트로 본다 */
export const titleKey = (name: string): string =>
  name.replace(/^[①-⑳]|[^\p{L}\p{N}]/gu, '').toLowerCase();

type Owner = { kind: 'chara' | 'support'; file: TrainingEventsFile };

/** 주인 파일의 끝에 붙이고 출처를 더한다. 인벤에 같은 이벤트가 생겼으면 멈춘다(표에서 지워야 한다) */
export function addExtraEvents(owners: readonly Owner[], src: unknown): void {
  for (const x of ExtraEventsSource.parse(src).items) {
    const file = owners.find((o) => o.kind === x.kind && o.file.owner.id === x.ownerId)?.file;
    const label = `보충 이벤트 ${x.kind} ${x.ownerId} "${x.nameKo}"`;
    if (!file) throw new Error(`${label}: 이벤트 파일이 없음`);
    const html = `<div class="word">(선택지 없음)</div><div class="reward">${x.rewards.map((r) => `<div>${skillLink(r)}</div>`).join('')}</div>`;
    const [event] = normalizeEvents(
      [{ name: x.nameKo, content: [html] }],
      x.kind === 'support' ? 's' : 'c',
      x.ownerId,
    );
    if (file.items.some((e) => titleKey(e.nameKo) === titleKey(x.nameKo)))
      throw new Error(`${label}: 인벤에도 있음. training-events-extra.json에서 지우세요`);
    file.items = [...file.items, event!];
    if (!file.meta.sources.some((s) => s.url === x.source.url))
      file.meta = { ...file.meta, sources: [...file.meta.sources, x.source] };
  }
}
