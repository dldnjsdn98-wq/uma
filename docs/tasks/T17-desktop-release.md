# T17 데스크톱 배포·자동 업데이트

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T00 | 02 문서 2.1·2.2 | `feat/t17-desktop-release` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T17-desktop-release.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t17-desktop-release로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

데스크톱 앱 설치본을 만들고 업데이트를 배포할 수 있게 한다.

## 범위

- electron-builder 설정(Windows NSIS 우선, macOS dmg 선택), 앱 아이콘·이름
- 자동 업데이트(GitHub Releases 등), 업데이트 채널(안정/베타)
- 데이터 폴더 위치·백업 폴더 설정, 충돌 로그(로컬)
- 코드 서명 필요성·비용 검토(결정은 사용자)
- 웹판 Cloudflare Pages 배포 파이프라인

## 만들 위치

`apps/desktop`(빌드 설정), CI 릴리스 워크플로

## 참고 자료

`docs/02-리빌드-기획.md` 2장

## 계약

- 사용: 셸·Platform

## 완료 기준

1. CI가 태그 push 시 설치본 생성
2. 설치 → 실행 → 업데이트 시나리오 확인

## 범위 밖

- 없음

## 열린 질문

- (작업 중 기록)

## 결정 기록

- **업데이트 배포처 = 공개 GitHub 저장소**(사용자 결정, 2026-12-10). 이 저장소는 비공개로 두고, 설치 파일과 업데이트 메타(latest.yml 등)만 별도 공개 저장소(예: `uma-releases`)의 Releases에 올린다. electron-updater provider는 `github`(owner/repo 설정값), 설정 하나로 generic URL로 바꿀 수 있게 둔다. 올리기는 CI에서 공개 저장소 쓰기 권한 토큰(Actions 비밀값)으로 하고, 토큰은 커밋하지 않는다. 공개 저장소 생성과 토큰 등록은 사용자가 한다.

- (작업 중 기록)
