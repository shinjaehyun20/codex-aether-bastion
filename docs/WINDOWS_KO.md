# Windows에서 원클릭으로 실행하기

Windows 10 또는 11에서 Node.js 20.19 이상의 20.x 버전이나 22.12 이상이 PATH에 있으면 사용할 수 있습니다. 프로젝트 폴더의 **start.bat**를 두 번 클릭하세요. 서버가 준비되면 기본 브라우저에서 `http://127.0.0.1:8787/`이 열립니다. 운영용 `dist/`가 있으면 바로 사용합니다. 소스만 받았다면 필요한 npm 의존성을 잠금 파일로 설치하고 `npm run build`를 실행한 뒤 정적 서버를 시작합니다.

종료할 때는 **stop.bat**를 두 번 클릭하세요. 실행할 때 만든 세션과 PID가 일치하는 서버에 서명한 로컬 종료 요청을 보냅니다. 서버와 동일 포트의 청취가 종료된 것을 확인한 뒤 완료합니다.

- 시작을 두 번 실행하면 같은 서버 주소를 엽니다.
- 기본 포트를 다른 프로그램이 사용 중이면 다음 명령으로 대체 포트를 선택할 수 있습니다. 정지할 때는 실행 시 기록된 포트를 자동으로 사용합니다.
- 로그와 실행 중의 세션 정보는 프로젝트의 `work/windows-server/`에서 확인할 수 있습니다.

```bat
set AETHER_PORT=18787
start.bat
stop.bat
```

## Windows에서 netstat 증명 재현하기

프로젝트 폴더에서 다음 명령을 실행하세요. `-OpenBrowser`를 포함하면 실행 확인 중 기본 브라우저도 엽니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tests\windows\verify-local-server.ps1 -Port 18787 -OpenBrowser
```

검증 스크립트는 실행 전 해당 포트의 리스너가 0개인지 검사합니다. 이어서 `start.bat`로 연 TCP 포트의 `netstat -ano -p TCP` 원본 행을 출력하고, 리스너 PID를 세션과 대조하며 게임 페이지의 HTTP 200을 확인합니다. `stop.bat` 이후에는 같은 주소에서 청취 0개, 같은 PID의 TCP 행 0개, 같은 PID의 프로세스 0개, 세션 파일 삭제를 검사합니다. 열린 브라우저가 오프라인 캐시를 표시할 수 있어 종료 판정은 OS의 리스너와 PID로 합니다.

## 클라우드에서 실제 검증한 결과

이 환경은 Linux입니다. 같은 Node 서버로 Chromium에서 정적 게임의 HTTP 200, WebGL 2, 서비스 워커 활성화와 콘솔 오류 0건을 확인했습니다. 아래는 실제 `ss`와 프로세스 조회 결과입니다.

```text
Before listener: 0
LISTEN 0 0 127.0.0.1:18787 0.0.0.0:* users:(("MainThread",pid=26860,fd=18))
After: listeners=0, recorded PID=26860 present=0
```

공유 런처의 Node 통합 테스트 3개도 통과했습니다. 두 번 시작했을 때 PID가 같고 종료 후 포트를 다시 사용할 수 있음을 확인했습니다. 무관한 리스너는 그대로 작동했으며, 빌드가 없는 테스트 프로젝트에서 `npm ci`와 패키지 빌드가 자동 실행됐습니다. Linux 샌드박스의 PID 1이 종료된 자식을 회수하지 않아 테스트 실행에는 자식 회수용 래퍼를 사용했습니다. Windows의 배치·브라우저 자동 실행 및 `netstat.exe` 원본 증명은 위 스크립트로 실제 Windows에서 확인할 항목입니다.
