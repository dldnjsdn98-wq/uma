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
- 실제 녹화로 판별이 틀리면 `packages/capture/profiles/default.json`(PC·19.5:9 보유 화면) 또는 `phone.json`(폰 비율·폰 육성 화면)의 탐침 색·위치를 고친다(코드 수정 없음).

## 폰(안드로이드) 녹화 (T19)

앱이 실제로 받는 프레임과 같게 만드는 것이 목표다. 앱은 폰 화면을 **짧은 변 720px**로 줄여 초당 1~3장을 읽는다(실기기 21:9 폰에서 720×1680).

1. 녹화 전: 방해 금지(알림 배너가 녹화에 찍히지 않게), 인자 공방 버블은 꺼 둔다(게임 화면만 찍히게).
2. 빠른 설정의 **화면 녹화**(소리 없음)로 세로 화면을 녹화한다. 화면마다 10~30초, 천천히 스크롤: 보유 목록, 서포트 목록·상세, 인자 상세, 스킬 구입, 육성 HUD·힌트·이벤트·스킬.
3. 녹화 파일을 PC로 옮기고(폰·저장소 밖에 둔다) 프레임을 뽑는다. 앱과 같은 크기로 줄인다:

   ```bash
   ffmpeg -i 녹화.mp4 -vf "fps=3,scale=720:-2" recordings/owned-cards-phone/frames/%04d.png
   ```

   앱은 상태 표시줄·내비게이션 바·검은 레터박스를 잘라 낸 **게임 영역만** 인식기에 넘긴다. 녹화에 막대가 찍혔으면 같은 영역으로 잘라 둔다(값은 아래 6번 진단 줄의 `게임 x,y W×H`를 720폭 기준으로 그대로 쓴다):

   ```bash
   ffmpeg -i 녹화.mp4 -vf "fps=3,scale=720:-2,crop=720:1560:0:40" recordings/owned-cards-phone/frames/%04d.png
   ```

4. 개인정보(트레이너 이름·ID·친구 코드·상단바의 알림 아이콘)를 가리거나 그 프레임을 뺀다. `truth.json`은 위 형식 그대로(`kind`에 화면 종류, 프레임마다 다르면 `frameKinds`).
5. `pnpm --filter @uma/tool-capture-check measure` — 실제 녹화 줄에서 화면 판별·인식 정확도를 본다. 앱과 같은 `loadScreenProfiles()`(default.json + phone.json)를 쓰므로 프레임 비율에 맞는 폰 프로필이 고른다(21:9 → `phone-21x9`).
6. 판별이 틀리면 **`packages/capture/profiles/phone.json`**의 그 비율 프로필(21:9면 `phone-21x9`)에서 탐침 색·위치, 목록 영역, 육성 화면 `regions`를 고친다. 19.5:9의 보유 화면만 `default.json`의 `portrait-tall`에 있다.
   - 폰에서 바로 보려면: 설정 > **개발 중 기능**을 켜고 가져오기 > 게임 화면 연결 → 상태 줄에 `원본 W×H → 게임 x,y W×H(비율) · 화면 종류 · 프로필 · …`가 보인다. 게임 영역은 네이티브가 가장자리 띠(상태 표시줄·내비게이션 바·레터박스)를 걷어 몇 프레임 같으면 고정한 값이고, 프로필은 그 비율로 고른다. "프로필 없음(비율 …)"이면 그 비율의 프로필이 없다는 뜻이다.
7. 육성 화면 정확도표(`measure:training`)는 지금 합성 영상만 잰다. 폰 육성 녹화는 4번까지 만들어 두고 화면 판별(`frameKinds`)부터 `measure`로 확인한다.

녹화 원본과 개인정보가 있는 프레임은 커밋하지 않는다(이 폴더 하위는 `.gitignore`로 막혀 있다). 검토를 마친 프레임만 `git add -f`.
