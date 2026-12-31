/**
 * AI에게 물어보기(TRN-17, T23): 보낼 글 만들기와 답 확인. 순수 함수. 요청을 보내는 것은 `Platform.ai`가, 언제 물을지와
 * 화면은 육성 기능이 한다
 */
export { readAnswer, type AiAnswer } from './answer.ts';
export { REASON_LIMIT, type Criterion } from './knowledge.ts';
export { ANSWER_SCHEMA, askRequest, type AskInput, type AskRequest } from './request.ts';
export { actionName } from './words.ts';
