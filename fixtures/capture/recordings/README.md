# 실제 게임 화면 녹화 fixture 자리 (T04)

PC 클라이언트(또는 폰) 녹화를 받으면 여기에 넣고 `pnpm --filter @uma/tool-capture-check measure`로 정확도를 잰다.
**개인정보 주의:** 트레이너 이름·ID·친구 코드가 보이는 프레임은 넣기 전에 가리거나 빼고, 확인 전에는 커밋하지 않는다
(이 폴더의 하위 폴더는 `.gitignore`로 막아 두었다. 검토를 마친 녹화만 `git add -f`로 올린다).

```
recordings/
  owned-cards-pc/          # 이름은 자유
    truth.json
    frames/0001.png …      # 영상에서 뽑은 프레임(초당 3장 권장)
```

프레임 뽑기(영상은 저장소에 넣지 않는다):

```bash
ffmpeg -i 녹화.mp4 -vf fps=3 recordings/owned-cards-pc/frames/%04d.png
```

`truth.json` 형식(필요한 항목만):

```json
{
  "kind": "owned-cards",
  "frameKinds": ["other", "owned-cards", "owned-cards"],
  "cards": ["100101", "100302"],
  "supports": [{ "id": "30028", "limitBreak": 4 }],
  "factors": [{ "name": "스피드", "stars": 3, "color": "blue" }]
}
```

- `kind`: 녹화의 주 화면(`owned-cards` · `support-list` · `support-detail` · `factor-detail` · `skill-purchase` · `other`)
- `frameKinds`: 프레임마다 화면이 다르면 프레임 순서대로(없으면 모두 `kind`)
- 실제 녹화로 판별이 틀리면 `packages/capture/profiles/default.json`의 탐침 색·위치를 고친다(코드 수정 없음).
