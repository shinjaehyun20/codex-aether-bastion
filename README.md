# Aether Bastion 3D

A browser-based WebGL 2 tower-defense game. Hold three invasion routes with five tower types, specialize your upgrades, and interrupt the Rift Lord's pulse with an orbital strike. Play the five-wave campaign or try to improve your saved Endless record.

## Play

Use a WebGL 2 browser and Node.js 20.19+ on 20.x, or Node.js 22.12+.

```sh
npm ci
npm run build
npm run preview
```

Open the address printed by Vite. On Windows, double-click `start.bat` to build if needed, start the loopback server, and open the default browser. Run `stop.bat` to stop that game's server. The default address is `http://127.0.0.1:8787/`. Keep that address stable to retain browser saves. Serve the contents of `dist/` over HTTPS to install the PWA and use its offline cache.

Drag to orbit and use the wheel or pinch to zoom. Select towers with **1–5**, choose a construction site, and press **Space** to start the wave. **Q** aims Orbital Strike, **E** slows enemies, and **Esc** pauses.

The quality setting exposes Auto, High, and Low. The Settings panel shows recent in-session quality decisions. Browser suspension and a lost WebGL context pause the simulation. The game rebuilds rendering resources when the context returns.

See the [Korean player guide](README_KO.md) and [verification report](VERIFICATION.md) for exact test output, the frame budget, and the Windows verification boundary.

## Screenshots

| Title and operation selection | Wave in progress |
| --- | --- |
| ![Title screen with campaign and difficulty selection](docs/screenshots/01-title.png) | ![Bastion under attack](docs/screenshots/02-combat.png) |

| Rift Lord combat | Tower specialization |
| --- | --- |
| ![Second-phase Rift Lord](docs/screenshots/03-boss.png) | ![Two tower upgrade branches](docs/screenshots/04-branches.png) |

| Victory and score | Mobile battlefield |
| --- | --- |
| ![Mission result with score breakdown](docs/screenshots/05-result.png) | ![Mobile play with touch build and zoom](docs/screenshots/06-mobile.png) |

| WebGL recovery | Adaptive quality log |
| --- | --- |
| ![An active operation suspended during actual WebGL context loss](docs/screenshots/07-context-recovery.png) | ![Observed quality changes in Settings](docs/screenshots/08-quality-history.png) |

## 2026-11-26 Windows·Chrome 추가 검증

현재 Windows 실행 위치는 이 저장소의 루트입니다. 시작: `start.bat`. 브라우저 주소: http://127.0.0.1:8787/ 종료: `stop.bat`.

Windows 종료 검증기가 이미 종료한 PID의 FIN_WAIT_2/TIME_WAIT 행을 실행 중 프로세스로 오판하던 조건을 고쳤습니다. 실제 listener·PID·session 기록은 각각 별도로 확인합니다.

생산 빌드에서 실제 WebGL2(GeForce RTX 5070 Ti)로 벌컨 포탑 건설(골드 420→310), 웨이브 전투·처치, 일시정지, 수동 저장, 새로 고침 후 같은 포탑 복원을 확인했습니다.

**확인 범위:** 이번 확인은 첫 웨이브의 핵심 저장 흐름입니다. 전체 캠페인·PWA 설치와 브라우저 자동 열기는 이번 추가 검증 범위에 포함하지 않았습니다.

![Windows Chrome 생산 빌드에서 포탑을 건설한 뒤 진행 중인 Aether 전투](docs/screenshots/windows-20261126.png)

이번 실제 Windows 결과와 이전 환경의 검증 기록은 [VERIFICATION.md](VERIFICATION.md)에서 구분해 확인할 수 있습니다.
