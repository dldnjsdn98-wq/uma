# tools/regression — 전체 회귀 비교

큰 변경의 전과 후를 같은 방법으로 재서 비교한다(T18). 앱이나 CI에는 쓰이지 않고 필요할 때 손으로 돌린다.

**기준 커밋: `945aeab2`** (2026-12-22, 리팩토링이 모두 병합된 시점). 기준을 새로 잡으면 이 줄을 고친다.

```bash
git worktree add --detach /tmp/uma-base 945aeab2          # 기준 코드를 따로 받는다
tools/regression/measure.sh /tmp/uma-base /tmp/out-base   # 하나에 약 50분. 두 개를 동시에 돌리지 않는다
tools/regression/measure.sh . /tmp/out-head
node tools/regression/compare.mjs /tmp/out-base /tmp/out-head
tools/regression/timing.sh /tmp/uma-base . /tmp/out-time  # 시간이 달라 보일 때: 번갈아 세 번씩
git worktree remove --force /tmp/uma-base
```

| 파일                | 하는 일                                                                                                                                               |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `measure.sh`        | 로컬 CI 9단계, 의존 그래프, 합성 fixture 해시, 골든 리포트, 비전 기준값, 인식표, 번들 크기, 화면 캡처. 단계별 결과는 `summary`, 자세한 내용은 `*.log` |
| `compare.mjs`       | 두 결과에서 다른 것만 적는다. 사라진 테스트, 순환, 화면의 픽셀·글자·콘솔 차이 포함                                                                    |
| `timing.sh`         | 시작·화면 전환·인식 시간을 번갈아 잰다. 한 번 잰 값은 기계 편차가 커서 믿지 않는다                                                                    |
| `screens.mjs`       | 모든 화면과 탭을 연다. 새 화면은 `ROUTES`에 더한다. 화면 문구가 바뀌면 예시 데이터를 넣는 `seed`도 고친다                                             |
| `fixtures-hash.mjs` | 합성 그림의 픽셀과 정답 해시                                                                                                                          |

- 준비: 리눅스, `xvfb-run`, 한글 글꼴(없으면 인식 측정이 빠진다).
- `measure.sh`는 커밋하지 않은 변경이 있으면 시작하지 않는다. 리포트 단계가 `docs/tasks` 파일을 다시 쓰고 되돌리기 때문이다.
- 결과 폴더는 저장소 밖에 둔다. 캡처와 측정 결과는 커밋하지 않는다.
- 실패가 나면 다른 작업 없이 그 테스트만 다시 돌리고, 기준 커밋에서도 같은지 본다.
- 첫 비교(#299)에서는 글자·구조가 같은데 글자 모서리만 10여 픽셀 다른 화면이 270장 중 5장 있었다.
