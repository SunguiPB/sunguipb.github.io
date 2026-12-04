# 「숭e」 우리 동네 치안 소식지 — 웹사이트

인천미추홀경찰서 숭의지구대 디지털 치안 소식지의 모바일 홈페이지와 관리 페이지입니다.

- 실제 주소: **https://sunguipb.github.io/**
- 저장소: `SunguiPB/sunguipb.github.io` (GitHub Pages, `main` 브랜치 루트)

## 화면 구성

| 파일 | 화면 |
|---|---|
| `index.html` | 첫 화면 — 숭e 타이틀, 부서 홍보 포스터, 현장 경찰관의 목소리, 지원 제도, 치안만족도 조사 |
| `videos.html` | 현장 경찰관의 목소리 전체 목록 |
| `support.html` | 알아두면 유용한 지원 제도 전체 목록 |
| `admin.html` | 관리 페이지 (사진·영상·지원 제도 수정 및 사이트 반영) |
| `data/site-data.json` | 홈페이지에 나오는 모든 내용 (사진 목록, 링크, 제목) |
| `images/posters/` | 홍보 포스터 사진 |
| `images/videos/` | 유튜브 썸네일 사본 (유튜브 접속이 안 될 때 대신 보여 주는 용도) |

첫 화면을 비롯한 모든 화면은 `data/site-data.json` 을 읽어서 그립니다. 그래서 내용을 추가하거나 지워도 화면 틀이 깨지지 않습니다.

## 관리 페이지 사용법 (담당자용)

1. **https://sunguipb.github.io/admin.html** 을 엽니다. (휴대폰·PC 모두 가능)
2. 탭에서 **포스터 / 영상 링크 / 지원 제도** 를 고치거나 추가합니다.
3. **미리보기** 로 먼저 확인합니다. (실제 사이트에는 아직 반영되지 않습니다)
4. **사이트에 바로 반영** 을 누르면 1~2분 뒤 실제 홈페이지에 나타납니다.

### 처음 한 번만: GitHub 토큰 넣기

「사이트에 바로 반영」은 GitHub에 파일을 올리는 방식이라 토큰이 한 번 필요합니다.

1. github.com 에 **SunguiPB** 계정으로 로그인
2. <https://github.com/settings/personal-access-tokens/new> 열기
3. Token name `숭e 관리`, Expiration `1년`
4. Repository access → **Only select repositories** → `sunguipb.github.io` 선택
5. Permissions → **Contents: Read and write**
6. **Generate token** → `github_pat_…` 값을 복사해 관리 페이지의 토큰 칸에 붙여넣고 **저장하고 연결 확인**

토큰은 그 브라우저에만 저장됩니다. 공용 컴퓨터에서는 사용 후 **토큰 삭제**를 눌러 주세요.
토큰이 없어도 수정·미리보기·`site-data.json` 내려받기는 그대로 할 수 있습니다.

### 사진 올릴 때

- JPG · PNG · WEBP 파일을 올릴 수 있습니다(여러 장 한 번에 가능). 아이폰 HEIC 사진은 JPG로 바꿔 주세요.
- 사진은 자동으로 긴 변 1200×1700px 이내로 줄여서 올라가므로 용량 걱정은 하지 않아도 됩니다.
- 첫 화면에는 A4 비율 틀에 **사진이 잘리지 않게** 들어갑니다. 정사각형 사진은 위아래에 여백이 생깁니다.

## 처음부터 다시 만들 때 / 문제가 생겼을 때

- 저장하지 않고 사이트의 최신 내용으로 다시 시작하려면 관리 페이지를 새로 열고, 「이전에 저장하지 않은 작업 내용이 있습니다」 창에서 **취소**를 누릅니다.
- 실수로 지웠다면 `git` 이력에서 `data/site-data.json` 이전 버전을 복구할 수 있습니다.
- **내려받기** 로 `site-data.json` 백업을 받아 둘 수 있습니다.

## 기술 메모

- 정적 사이트(빌드 도구 없음). GitHub Pages 가 `main` 브랜치 루트를 그대로 서비스합니다.
- Google Analytics 4 측정 ID `G-WZ5QZH0VQ8` 이 `index.html` · `videos.html` · `support.html` 에 들어 있습니다. (`admin.html` 은 제외)
- 웹 접근성: 이미지 대체 텍스트, 키보드 조작, 44px 이상 터치 영역, 명도 대비를 고려했습니다.
- 반영은 GitHub Contents API 로 `data/site-data.json` 과 새 사진 파일을 직접 커밋합니다.
