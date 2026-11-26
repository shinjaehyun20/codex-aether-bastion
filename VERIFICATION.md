# 3사이클 검증 기록

검증 일자 2026-11-25 (KST). 기준 `main` 커밋은 `bad3b7d42427c56e10fd6c072ea1eaa8c1ba70ae`입니다. Linux x86_64, Node.js 24.22.3, npm 11.19.1, Chromium 156.0.8078.79 및 ANGLE SwiftShader에서 실행했습니다.

## 실동작·부분·미구현

| 항목 | 상태 | 확인 방법 |
| --- | --- | --- |
| 적응형 품질 로그와 프레임 예산 | 실동작 | 실제 SwiftShader 프레임에서 자동 등급 전환을 관찰하고, 동일한 전투 상태에서 드로 호출·삼각형·픽셀과 셰이더 읽기 범위를 수집했습니다. |
| WebGL 손실 및 복구 | 실동작 | 실제 `WEBGL_lose_context`를 사용했습니다. 손실 중 전투가 멈추고 크기 변경 후 동일한 전투가 다시 렌더링됐습니다. |
| 리사이즈·탭 복귀·저사양·세이브·언어 | 실동작 | 브라우저 테스트 각각 1개. 탭 전환은 Chromium의 신뢰된 `visibilitychange` 이벤트를 확인했습니다. |
| 기존 캠페인·무한·모바일·PWA | 실동작 | 기존 Playwright 시나리오를 다시 실행했습니다. |
| Windows 원클릭 시작·종료 | 부분 | 공통 Node 런처를 Linux에서 실제 게임 번들에 사용해 HTTP 200과 WebGL 2를 확인했습니다. 종료 후 리스너와 PID가 모두 사라졌습니다. Windows 배치 실행과 `netstat.exe`는 Windows 호스트에서 검증해야 합니다. |
| 하드웨어 GPU 성능 | 부분 | SwiftShader의 타이머·프레임·렌더 비용만 측정했습니다. 물리 GPU의 60 FPS 달성 여부는 미검증입니다. |
| 미구현 | 해당 없음 | 요청한 코드와 재현 스크립트를 추가했습니다. 위 표에 실행 환경상 미검증인 부분을 표시했습니다. |

## 프레임 예산

1440×900 CSS 픽셀, 기본 DPR 1, 쉬움 웨이브 1에서 서리 첨탑 5기와 적 3기가 등장한 같은 전투를 일시정지하고 비교했습니다. 드로 호출과 삼각형은 대표 프레임에서 Three.js가 세었습니다. CPU 시간은 첫 등급 전환 프레임을 뺀 중앙값입니다. 60 FPS에서는 프레임당 16.67 ms를 사용할 수 있습니다.

| 품질 | 드로 호출 | 삼각형 | 컬러 패스 | 렌더 타깃 픽셀 합 | 후처리 텍스처 샘플 호출 추정 범위 | CPU 프레임 / 제출 중앙값 | SwiftShader 타이머 중앙값 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 높음 | 169 | 54,444 | 5 | 2,700,324 | 10,395,378–15,579,378 | 5.65 / 3.25 ms (18프레임) | 602.56 ms (3개) |
| 중간 | 164 | 46,772 | 5 | 2,098,962 | 9,596,790–14,780,790 | 5.95 / 5.40 ms (2프레임) | 자동 전환 구간 표본 없음 |
| 낮음 | 152 | 44,414 | 1 | 914,004 | 0 | 3.70 / 2.55 ms (24프레임) | 198.69 ms (3개) |

컬러 패스와 타깃 픽셀 합은 월드·블룸·합성 렌더 표면의 크기입니다. 그림자 패스와 오버드로는 픽셀 합에서 제외합니다. 그림자를 실제로 다시 그리는 프레임의 드로 호출·삼각형은 계측됩니다. 위 샘플에서 높음의 그림자 갱신 프레임은 238–240회, 79,730–80,466삼각형이었습니다. 텍스처 샘플 범위는 블룸·합성의 셰이더 코드 경로에 근거해 계산하며, 재질 셰이더·캐시·메모리 대역폭·명령 처리량은 포함하지 않습니다. 낮음의 0은 후처리 샘플 호출 비용입니다.

타이머 쿼리 결과는 비동기로 들어오므로 쿼리를 제출한 프레임과 등급에 귀속했습니다. 중간 등급의 최초 CPU 프레임은 약 2,997 ms였고, 다음 전환 전 지속 구간은 2프레임이었습니다. 등급을 스스로 낮추는 과정을 측정하는 동안 중간 등급의 타이머 쿼리는 수집되지 않았습니다.

### 관찰된 자동 품질 로그

실제 프레임 이외의 시간을 주입하지 않은 프로파일러 기록입니다. 강제 저사양 E2E에서 사용한 시험 입력은 `test-input`으로 별도 표시합니다.

| 전환 | 이전 등급에서 측정한 FPS | 평균 프레임 간격 | 출처 |
| --- | ---: | ---: | --- |
| 높음 → 중간 | 2 | 533.35 ms | `observed` |
| 중간 → 낮음 | 2 | 641.60 ms | `observed` |

[설정의 실제 품질 기록 화면](docs/screenshots/08-quality-history.png)은 별도 프로파일러 실행에서 캡처했습니다. 기록의 프레임 간격은 실행마다 달라집니다.

## Windows 런처

[Windows 실행 및 검증 가이드](docs/WINDOWS_KO.md)에 실행·종료와 포트 변경 방법이 있습니다. Windows에서 프로젝트를 받은 뒤 다음 명령을 실행하면 `start.bat`·`stop.bat`를 호출하여 실제 `netstat.exe` 리스너 행, 포트와 PID, HTTP 상태와 종료 후 잔류 검사를 출력합니다. 이 명령은 이번 Linux 세션에서 실행하지 못했습니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\windows\verify-local-server.ps1 -Port 18787 -OpenBrowser
```

Windows 실행 환경 확인 결과는 아래에 있습니다. 클라우드 컨테이너의 PID 1이 종료된 자식을 회수하지 않아 최초 공유 런처 실행은 Linux에 defunct PID를 남겼습니다. 다음 공유 런처 시험과 실동작 증명에서는 자식 회수용 서브리퍼를 사용했고, 해당 실행에서 기록한 PID와 리스너가 모두 사라졌습니다. GitHub Actions 권한과 포함 사용량 조회는 모두 403이었습니다. Windows 러너 검증은 실행하지 않았습니다.

## 명령과 출력 원문

빌드, 단위 테스트, 브라우저, 런처의 성공 실행 출력입니다. 시간과 PID는 기록된 실행의 값입니다.

### 운영용 빌드

```text
$ npm run build

> aether-bastion-3d@1.0.0 build
> npm run typecheck && vite build


> aether-bastion-3d@1.0.0 typecheck
> tsc --noEmit

npm notice
npm notice New major version of npm available! 11.19.1 -> 12.2.3
npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
npm notice To update run: npm install -g npm@12.2.3
npm notice
vite v7.3.8 building client environment for production...
transforming...
✓ 24 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                       0.86 kB │ gzip:   0.51 kB
dist/sw.js                            1.56 kB
dist/assets/vulcan-D5cw09hz.webp     15.72 kB
dist/assets/rail-AGe3xm1l.webp       15.77 kB
dist/assets/frost-BVjfK2jq.webp      16.47 kB
dist/assets/arc-QWLYfy3R.webp        16.58 kB
dist/assets/sunburst-CYOCAuYb.webp   17.52 kB
dist/assets/index-DsJXeiaB.css       32.38 kB │ gzip:   8.62 kB
dist/assets/index-D7tiDkur.js       174.24 kB │ gzip:  60.92 kB
dist/assets/three-ybBXPdz4.js       499.76 kB │ gzip: 125.71 kB
✓ built in 1.85s
npm notice
npm notice New major version of npm available! 11.19.1 -> 12.2.3
npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
npm notice To update run: npm install -g npm@12.2.3
npm notice
```

### Vitest

```text
$ npm test

> aether-bastion-3d@1.0.0 test
> vitest run


 RUN  v4.1.12 /workspace


 Test Files  4 passed (4)
      Tests  102 passed (102)
   Start at  00:37:54
   Duration  1.03s (transform 602ms, setup 0ms, import 857ms, tests 417ms, environment 1ms)

npm notice
npm notice New major version of npm available! 11.19.1 -> 12.2.3
npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
npm notice To update run: npm install -g npm@12.2.3
npm notice
```

### 공통 런처 통합 테스트

```text
$ python3 tests/windows/linux-subreaper.py node --test tests/windows/local-server.test.mjs
✔ serves the build, shares one PID across starts, and releases the listener and PID (1611.128991ms)
ℹ Port 35239 and PID 28061 active during run, absent after stop; port rebound successfully.
✔ rejects an unrelated listener even when its PID was written into a bad session (547.819253ms)
✔ bootstraps a missing dist with npm ci and the package build (1362.763102ms)
ℹ tests 3
ℹ suites 0
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3670.853344
```

### 실제 게임 정적 서빙 및 종료

클라우드 검증용 임시 스크립트에서 빌드한 게임의 복사본을 분리된 경로에 두고, 공통 런처로 시작했습니다. 테스트 브라우저 자동 실행을 끈 상태에서 별도 Chromium으로 WebGL 2와 서비스 워커를 확인한 뒤, 같은 런처의 정지 명령과 `ss`·`ps`를 사용했습니다.

```text
$ python3 work/reap-aether.py bash work/windows-release-proof.sh
Before listener: 0
Aether is ready at http://127.0.0.1:18787/ (PID 26860).
During ss -ltnp:
LISTEN 0      0      127.0.0.1:18787 0.0.0.0:* users:(("MainThread",pid=26860,fd=18))
  26860 Ssl  MainThread
HTTP/1.1 200 OK
Content-Type: text/javascript; charset=utf-8
Content-Length: 1557
{"title":"Aether Bastion 3D","http":200,"webgl2":true,"serviceWorker":true,"errors":0}
Aether stopped. PID 26860 exited and port 18787 has no listener.
After: listeners=0, recorded PID=26860 present=0
```

### SwiftShader 렌더 프로파일

```sh
npx vite build --mode e2e --outDir work/cycle3-profile/dist
node tests/e2e/profile-render.mjs --require-transitions
```

<details>
<summary>프로파일러 출력 원문</summary>

```json
{
  "browser": "156.0.8078.79",
  "viewport": [
    1440,
    900
  ],
  "renderer": {
    "driver": "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "timerExtension": true,
    "devicePixelRatio": 1
  },
  "mode": "Forced SwiftShader. Observed frame times are software- and sandbox-specific.",
  "scenario": {
    "wave": 1,
    "difficulty": "easy",
    "paused": true,
    "elapsed": 7.466666666666648,
    "towers": [
      {
        "padId": "p01",
        "kind": "frost",
        "level": 1,
        "branch": null
      },
      {
        "padId": "p02",
        "kind": "frost",
        "level": 1,
        "branch": null
      },
      {
        "padId": "p03",
        "kind": "frost",
        "level": 1,
        "branch": null
      },
      {
        "padId": "p04",
        "kind": "frost",
        "level": 1,
        "branch": null
      },
      {
        "padId": "p05",
        "kind": "frost",
        "level": 1,
        "branch": null
      }
    ],
    "enemyCount": 3
  },
  "observations": [
    {
      "sequence": 2,
      "mode": "auto",
      "from": "high",
      "to": "medium",
      "reason": "slow-window",
      "fps": 2,
      "averageMs": 533.35,
      "source": "observed"
    },
    {
      "sequence": 3,
      "mode": "auto",
      "from": "medium",
      "to": "low",
      "reason": "slow-window",
      "fps": 2,
      "averageMs": 641.6,
      "source": "observed"
    }
  ],
  "tiers": [
    {
      "tier": "high",
      "frames": 19,
      "steadyFrames": 18,
      "budget": {
        "drawCalls": 169,
        "triangles": 54444,
        "passes": 5,
        "renderPixels": 2700324,
        "worldPixels": 1120743,
        "canvasPixels": 1296000,
        "postPixels": 1579581,
        "shaderTextureReadsLowerBound": 10395378,
        "shaderTextureReadsUpperBound": 15579378,
        "pixelRatio": 1
      },
      "firstFrameCpuMs": 3,
      "firstFrameSubmitMs": 2,
      "cpuFrameMs": {
        "count": 18,
        "min": 2.300000000745058,
        "median": 5.65,
        "max": 7.5
      },
      "cpuSubmitMs": {
        "count": 18,
        "min": 1.5,
        "median": 3.25,
        "max": 6.799999998882413
      },
      "gpuMs": {
        "count": 3,
        "min": 452.868454,
        "median": 602.56,
        "max": 629.338207
      },
      "gpuQueries": [
        {
          "frame": 56,
          "milliseconds": 629.338207
        },
        {
          "frame": 64,
          "milliseconds": 452.868454
        },
        {
          "frame": 72,
          "milliseconds": 602.564691
        }
      ]
    },
    {
      "tier": "medium",
      "frames": 3,
      "steadyFrames": 2,
      "budget": {
        "drawCalls": 164,
        "triangles": 46772,
        "passes": 5,
        "renderPixels": 2098962,
        "worldPixels": 690507,
        "canvasPixels": 1296000,
        "postPixels": 1408455,
        "shaderTextureReadsLowerBound": 9596790,
        "shaderTextureReadsUpperBound": 14780790,
        "pixelRatio": 1
      },
      "firstFrameCpuMs": 2996.800000000745,
      "firstFrameSubmitMs": 2996.4000000003725,
      "cpuFrameMs": {
        "count": 2,
        "min": 5.299999998882413,
        "median": 5.95,
        "max": 6.599999999627471
      },
      "cpuSubmitMs": {
        "count": 2,
        "min": 4.599999999627471,
        "median": 5.4,
        "max": 6.200000001117587
      },
      "gpuMs": null,
      "gpuQueries": []
    },
    {
      "tier": "low",
      "frames": 25,
      "steadyFrames": 24,
      "budget": {
        "drawCalls": 152,
        "triangles": 44414,
        "passes": 1,
        "renderPixels": 914004,
        "worldPixels": 914004,
        "canvasPixels": 914004,
        "postPixels": 0,
        "shaderTextureReadsLowerBound": 0,
        "shaderTextureReadsUpperBound": 0,
        "pixelRatio": 0.84
      },
      "firstFrameCpuMs": 593.8000000007451,
      "firstFrameSubmitMs": 592.6999999992549,
      "cpuFrameMs": {
        "count": 24,
        "min": 1.5,
        "median": 3.7,
        "max": 39.30000000074506
      },
      "cpuSubmitMs": {
        "count": 24,
        "min": 1.099999999627471,
        "median": 2.55,
        "max": 38.19999999925494
      },
      "gpuMs": {
        "count": 3,
        "min": 169.525417,
        "median": 198.69,
        "max": 467.583497
      },
      "gpuQueries": [
        {
          "frame": 80,
          "milliseconds": 467.583497
        },
        {
          "frame": 88,
          "milliseconds": 198.690087
        },
        {
          "frame": 96,
          "milliseconds": 169.525417
        }
      ]
    }
  ],
  "errors": []
}
```

</details>

### Windows 실행 환경과 Actions 조회

```text
Linux 6.18.57 x86_64
cmd.exe unavailable
powershell.exe unavailable
pwsh unavailable
wine unavailable
qemu-system-x86_64 unavailable
    PID    PPID STAT COMMAND         COMMAND
      1       0 Ss   tail            tail -f /dev/null
  22886       1 Zs   MainThread      [MainThread] <defunct>
```

```text
$ gh api repos/shinjaehyun20/codex-aether-bastion/actions/permissions --jq '{enabled,allowed_actions}'
{"message":"Resource not accessible by integration","documentation_url":"https://docs.github.com/rest/actions/permissions#get-github-actions-permissions-for-a-repository","status":"403"}
gh: Resource not accessible by integration (HTTP 403)

$ gh api users/shinjaehyun20/settings/billing/actions --jq '{total_minutes_used,included_minutes,total_paid_minutes_used}'
{"message":"Resource not accessible by integration","documentation_url":"https://docs.github.com/rest/billing/billing#get-github-actions-billing-for-a-user","status":"403"}
gh: Resource not accessible by integration (HTTP 403)
```

### Playwright 전체 실행

14개가 통과했습니다. 신규 엣지케이스 5종과 WebGL 네이티브 손실·복구 1종을 포함합니다. 타이틀, 전투, 보스 2단계, 강화 분기, 결과, 모바일, 실제 컨텍스트 손실, 관찰된 품질 로그 등 실제 브라우저 캡처 8장은 [한글 README](README_KO.md#스크린샷)에 삽입했습니다.

<details>
<summary>Playwright 출력 원문</summary>

```text
$ npm run test:e2e

> aether-bastion-3d@1.0.0 test:e2e
> playwright test

[WebServer] (node:27655) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:27668) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] npm notice
[WebServer] npm notice New major version of npm available! 11.19.1 -> 12.2.3
[WebServer] npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
[WebServer] npm notice To update run: npm install -g npm@12.2.3
[WebServer] npm notice
[WebServer] (node:27689) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:27702) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:27721) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] (node:27734) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] npm notice
[WebServer] npm notice New major version of npm available! 11.19.1 -> 12.2.3
[WebServer] npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
[WebServer] npm notice To update run: npm install -g npm@12.2.3
[WebServer] npm notice
[WebServer] (node:27768) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)
[WebServer] npm notice
[WebServer] npm notice New major version of npm available! 11.19.1 -> 12.2.3
[WebServer] npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
[WebServer] npm notice To update run: npm install -g npm@12.2.3
[WebServer] npm notice
[WebServer] (node:27789) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

Running 14 tests using 1 worker

(node:27801) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
WebGL samples: 164 distinct, 165 non-black (ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver))
  ✓   1 [game] › tests/e2e/bastion.spec.ts:16:1 › renders a WebGL world, builds and upgrades, earns kill gold, pauses, restarts and reaches defeat (27.8s)
  ✓   2 [game] › tests/e2e/bastion.spec.ts:121:1 › orbits and zooms the battlefield, then casts both keyboard skills (9.4s)
Campaign won: 397.62 simulation seconds, 138 kills, 100/100 core HP
  ✓   3 [game] › tests/e2e/bastion.spec.ts:239:1 › clears all five waves through player controls and shows the boss bar and victory (47.3s)
Endless: wave 6, score 37020, best 37020
  ✓   4 [game] › tests/e2e/bastion.spec.ts:289:1 › endless mode defeats the fifth-wave boss, proceeds into wave six and retains a best record (35.4s)
  ✓   5 [game] › tests/e2e/bastion.spec.ts:325:1 › saves and restores an active difficulty, tower branch and battle, then clears the save (14.3s)
Auto quality: live 1FPS; render DPR 1.65 → 0.84
  ✓   6 [game] › tests/e2e/bastion.spec.ts:379:3 › automatic graphics scaling › publishes measured FPS and changes render resolution without overriding a manual selection (11.2s)
  ✓   7 [game] › tests/e2e/bastion.spec.ts:422:3 › touch-sized viewport › fits the battlefield, builds by tap and zooms with a two-finger pinch (7.9s)
Resize: 957×638 → 772×512, 157 distinct colors
  ✓   8 [game] › tests/e2e/resilience.spec.ts:34:1 › resizes the WebGL drawing buffer and pad projections during a live wave (9.8s)
Native tabs: trusted hidden→visible, simulation time advanced 0.03s after 1.5s hidden
  ✓   9 [game] › tests/e2e/resilience.spec.ts:65:1 › returns from a background tab without fast-forwarding the live wave (11.6s)
Forced low: 5→1 passes, 3593161→446247 pixels
  ✓  10 [game] › tests/e2e/resilience.spec.ts:135:3 › forced graphics budget › uses one measured pass and a smaller framebuffer in explicit low mode (11.4s)
  ✓  11 [game] › tests/e2e/resilience.spec.ts:169:1 › discards malformed save data and can subsequently resume a fresh valid save (12.2s)
  ✓  12 [game] › tests/e2e/resilience.spec.ts:195:1 › changes live and accessible language, persists through reload, and switches back (9.6s)
Native WebGL restoration: 165→165 distinct colors
  ✓  13 [game] › tests/e2e/resilience.spec.ts:225:1 › recovers natively from WEBGL_lose_context and redraws the same active game (13.9s)
(node:29088) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
(Use `node --trace-warnings ...` to show where the warning was created)
  ✓  14 [pwa] › tests/e2e/pwa.spec.ts:3:1 › production service worker serves the game shell and assets offline (12.7s)

  14 passed (4.1m)
npm notice
npm notice New major version of npm available! 11.19.1 -> 12.2.3
npm notice Changelog: https://github.com/npm/cli/releases/tag/v12.2.3
npm notice To update run: npm install -g npm@12.2.3
npm notice
```

</details>

## 2026-11-26 Windows·Chrome 추가 검증

이 절은 이전 검증 스냅샷을 보존한 추가 결과입니다. 기준 커밋(이번 부분 교정 전): `54c3065dfe73b8dd94b6bd1d9902281f61a47128`. 기준 소스와 이번 부분 교정을 적용한 task-owned Windows 복사본에서 2026-11-26에 확인했습니다.

환경: Windows 10.0.26300, Chrome 157.0.8103.80. 회귀·브라우저 검수에는 설치된 Python 3.13.12를 사용했고, 실제 BAT는 현재 PC의 python/py/Node 진입점을 실행했습니다. 외부 계정·사용자 업무 데이터 대신 저장소의 합성 fixture를 사용했습니다.

- **회귀·빌드:** npm ci → npm run build → npm test: 기존 lockfile 설치·생산 빌드 성공, 단위 테스트 102개 통과.
- **실제 Windows 진입:** 실제 start.bat/stop.bat, 검증용 AETHER_PORT=18787 및 AETHER_NO_BROWSER=1 사용. 정적 HTML HTTP 200, PID 66596 종료·listener 0·session 제거 확인. 종료 뒤 FIN_WAIT_2 1행은 프로세스 생존과 구분했습니다.
- **Chrome 핵심 흐름:** 생산 빌드에서 실제 WebGL2(GeForce RTX 5070 Ti)로 벌컨 포탑 건설(골드 420→310), 웨이브 전투·처치, 일시정지, 수동 저장, 새로 고침 후 같은 포탑 복원을 확인했습니다.
- **저장본 확인:** 실제 실행에 테스트 전용 전역 객체가 없음을 확인했습니다. JavaScript 오류와 외부 요청은 0건입니다.
- **교정:** Windows 종료 검증기가 이미 종료한 PID의 FIN_WAIT_2/TIME_WAIT 행을 실행 중 프로세스로 오판하던 조건을 고쳤습니다. 실제 listener·PID·session 기록은 각각 별도로 확인합니다.
- **경계:** 이번 확인은 첫 웨이브의 핵심 저장 흐름입니다. 전체 캠페인·PWA 설치와 브라우저 자동 열기는 이번 추가 검증 범위에 포함하지 않았습니다.

대표 PNG를 실제 표시해 직접 검수했습니다. [Windows 캡처](docs/screenshots/windows-20261126.png), SHA-256 `daf59ee5936b783eb64fdf9006e3176f45de0b64580326cc5ade8e4c7c2bfcff`, 크기 1440×1000. 이전 화면 이미지는 그대로 보존했습니다.

원시 검증 증거는 작업 복사본의 `D:\workspace\scratch\codex-sync-repair-20261126\verification\codex-aether-bastion` 아래 `baseline.txt`, `ui-result.json`, `current-followup.txt`에 있습니다. UI 결과 SHA-256 `1528127be65761e9f856d19f3a2f3aa0e28320b2ba7819a09ae38a6c413e6e6f`, native 증거 SHA-256 `1f55f2077b712fa49edcab165ac0b4d9f55ce76b8a7ba5cea5cf9b945825f883`.
