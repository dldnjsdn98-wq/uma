# 외부 디자인 스킬

원본을 그대로 복사해 두었다. 고치지 말고, 갱신할 때는 원본에서 다시 복사한다.

| 스킬 | 원본 | 커밋 | 라이선스 |
|---|---|---|---|
| hallmark | github.com/Nutlope/hallmark (`skills/hallmark`) | 04977e1 | MIT |
| impeccable | github.com/pbakaus/impeccable (`plugin/skills/impeccable`) | 637e3ad | Apache-2.0 (`NOTICE.md` 포함) |
| ui-ux-pro-max | github.com/nextlevelbuilder/ui-ux-pro-max-skill (`.claude/skills/ui-ux-pro-max`) | 2201485 | MIT |

- 뺀 것: hallmark의 `*.test.mjs`와 `scripts/fixtures`, ui-ux-pro-max의 `scripts/tests`.
- impeccable의 자동 훅(SessionStart·PostToolUse)은 넣지 않았다. 명령으로 부를 때만 동작한다. `scripts/impeccable`은 처음 실행할 때 GitHub 릴리스에서 엔진을 받는다.
- hallmark의 이미지 생성(comp) 단계는 `TOGETHER_API_KEY`가 있을 때만 돈다. 이 저장소에는 두지 않는다.
- 판단이 엇갈리면 `docs/05-UI-디자인-원칙.md`와 `packages/ui` 토큰을 따른다.
