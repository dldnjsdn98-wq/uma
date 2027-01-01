import Anthropic from '@anthropic-ai/sdk';
import type { AiModel, AiUsage } from '@uma/platform';
import {
  AiFailure,
  CLAUDE_ORIGIN,
  failureOfStatus,
  MAX_OUTPUT_TOKENS,
  parseAnswer,
  type AiCall,
  type AiQuestion,
} from './http.ts';

/** Claude(공식 SDK). 다시 보내기와 제한 시간은 service.ts가 맡는다. */

/** 환경 변수(ANTHROPIC_BASE_URL·AUTH_TOKEN·LOG)가 주소나 로그를 바꾸지 못하게 모두 적는다 */
const clientOf = ({ key, fetch }: AiCall) =>
  new Anthropic({
    apiKey: key,
    authToken: null,
    baseURL: CLAUDE_ORIGIN,
    fetch,
    maxRetries: 0,
    logLevel: 'off',
  });

function toFailure(e: unknown): unknown {
  if (e instanceof Anthropic.APIConnectionError) return new AiFailure('offline', true);
  if (e instanceof Anthropic.APIError && e.type === 'billing_error') return new AiFailure('quota');
  if (e instanceof Anthropic.APIError && e.status) return failureOfStatus(e.status);
  return e;
}

/** JSON 스키마와 effort를 함께 쓸 수 있는 모델만 */
export async function claudeModels(call: AiCall): Promise<AiModel[]> {
  const out: AiModel[] = [];
  try {
    for await (const m of clientOf(call).models.list({ limit: 100 }, { signal: call.signal })) {
      const can = m.capabilities;
      if (m.lifecycle === 'retired') continue;
      // 형식에는 늘 있다고 되어 있지만, 일부만 온 모델 하나 때문에 목록 전체를 잃지 않는다
      if (can?.structured_outputs?.supported && can.effort?.low?.supported)
        out.push({ id: m.id, name: m.display_name });
    }
  } catch (e) {
    throw toFailure(e);
  }
  return out;
}

export async function askClaude(q: AiQuestion, call: AiCall) {
  let message: Anthropic.Message;
  try {
    message = await clientOf(call).messages.create(
      {
        model: q.model,
        max_tokens: MAX_OUTPUT_TOKENS,
        // 앞부분은 턴마다 같으므로 캐시한다
        system: [{ type: 'text', text: q.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: q.input }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: q.schema } },
      },
      { signal: call.signal },
    );
  } catch (e) {
    throw toFailure(e);
  }
  const u = message.usage;
  const cached = u.cache_read_input_tokens ?? 0;
  const usage: AiUsage = {
    input: u.input_tokens + cached + (u.cache_creation_input_tokens ?? 0),
    cached,
    output: u.output_tokens,
  };
  if (message.stop_reason === 'refusal') throw new AiFailure('refused', false, usage);
  if (message.stop_reason !== 'end_turn') throw new AiFailure('bad-output', false, usage);
  const text = message.content.findLast((b) => b.type === 'text');
  return parseAnswer(text?.text, usage);
}
