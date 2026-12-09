# GitHub Pages 배포

배포 경로는 `/codex-aether-bastion/`이며 기본 실행 주소는 `http://127.0.0.1:8787/`입니다. 빌드에는 Node 20.19 이상 또는 Node 22.12 이상과 npm이 필요합니다.

## 저장소 소유자 설정

1. 소스, 빌드 파일, 문서와 캡처를 검토하고 공개 범위를 결정합니다. 공개 전환을 선택했다면 저장소 **Settings → General → Danger Zone → Change repository visibility → Public**에서 변경을 확인합니다.
2. **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 선택합니다.
3. PR이 검토되어 `main`에 반영된 뒤 **Actions → Deploy Aether Bastion to Pages**에서 실행 결과를 확인합니다. 같은 워크플로를 다시 실행하려면 **Run workflow → main**을 선택합니다. `github-pages` 환경에 승인 규칙이 있다면 소유자가 배포를 승인합니다.
4. 성공한 `deploy` 작업에 표시되는 **View deployment**를 열고 타이틀에서 전장을 선택합니다. 처음 온라인 상태에서 설치한 뒤, 앱을 닫고 오프라인에서 다시 열어 저장한 작전을 확인합니다.

[GitHub Pages 게시 원본 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 파이프라인

| 작업 | 실행 내용 |
| --- | --- |
| test | Node 20, 22에서 각각 `npm ci`, `npm test` |
| build | Node 22에서 `npm ci`, `AETHER_DEPLOY_TARGET=pages` 환경으로 `npm run build`, Pages 설정 확인, `dist/` 업로드 |
| deploy | `github-pages` 환경에 아티팩트 배포 |

워크플로는 `main` 푸시 또는 수동 실행에서 시작하며 동일한 `pages` 그룹의 배포를 순서대로 실행합니다. 테스트에는 저장소 읽기, 빌드에는 저장소와 Pages 설정 읽기, 배포에는 `pages: write`와 `id-token: write` 권한이 적용됩니다.

## 로컬에서 확인

기본 설치 경로에서 게임을 빌드하고 실행합니다.

```sh
npm ci
npm test
npm run build
node tests/e2e/static-preview.mjs 8787 /
```

브라우저에서 `http://127.0.0.1:8787/`를 엽니다. 서브경로 빌드는 아래 명령으로 별도 디렉터리에 생성합니다.

```sh
npm run build -- --mode pages --outDir work/dist-pages
node tests/e2e/static-preview.mjs 4174 /codex-aether-bastion/ work/dist-pages
```

`http://127.0.0.1:4174/codex-aether-bastion/`에서 새로고침하고 브라우저 개발자 도구의 **Application → Manifest**에서 앱 ID와 시작 URL, 서비스워커 범위를 확인합니다. 운영 사이트와 로컬 주소는 서로 다른 origin이므로 작전 기록을 각각 저장합니다. 서비스워커는 현재 범위의 HTML, 번들, 아트, 아이콘, 글꼴을 설치 시 캐시에 기록합니다. HTTPS와 루프백 주소에서 사용할 수 있습니다.

두 서버를 종료하고 `npm run test:e2e -- --project=pwa-local --project=pwa`를 실행하면 각 주소에서 설치 매니페스트, SW 제어, 온라인 새로고침, 오프라인 재방문과 실제 방어 시설 건설까지 검사합니다. Chromium이 설치되어 있어야 합니다. Playwright Chromium은 `npx playwright install chromium`으로 준비할 수 있습니다.

## 공개 전 검증

- Chromium 156.0.8078.79에서 배포용 빌드를 로컬 `/codex-aether-bastion/`에 마운트했습니다. 설치 오류 0건, 매니페스트 ID와 서비스워커 범위가 일치했습니다.
- 로컬 루트와 Pages 서브경로를 마운트한 두 운영 빌드에서 Playwright 검사가 모두 통과했습니다. 온라인 새로고침과 서비스워커의 오프라인 재방문을 확인했고, 캐시에 없는 네트워크 요청이 실패한 상태에서 포탑을 건설하고 1웨이브를 시작했습니다. 독립 실행 결과는 2건 통과, 0건 실패였습니다.
- 임시 Linux 브라우저 프로필에서 DevTools 프로토콜의 `PWA.install`로 설치하고 `PWA.getOsAppState`로 등록을 확인했습니다. 앱 실행 방식을 별도 창으로 지정한 뒤 `PWA.launch`로 열었습니다. 열린 게임 창에서 앱 URL과 제목, `(display-mode: standalone)` 일치를 확인한 뒤 설치를 제거했습니다.
- Node 20.20.2와 22.23.5에서 로컬 단위 테스트를 실행했습니다. 테스트 잡의 Node 버전, 빌드·배포 잡의 의존 관계와 권한은 워크플로 YAML에서도 확인했습니다.
- 저장소 공개 전환, GitHub 호스팅 워크플로 실행, 공개 주소의 실제 설치, Windows·iOS·Android 시스템 설치 UI 확인은 **NOT_RUN**입니다.

추적 중인 파일과 diff에 추가된 줄에서 개인 사용자 절대경로, 개인 키 헤더, 일반적인 GitHub·AWS·Slack·API 토큰 패턴 일치는 각각 0건이었습니다. 이전 보고서의 내부 빌드 경로 1줄은 이번 변경에서 제거했습니다. 과거 커밋에는 해당 경로가 남아 있습니다. 최종 검사와 플레이 결과는 [VERIFICATION](../VERIFICATION.md)에 기록합니다.
