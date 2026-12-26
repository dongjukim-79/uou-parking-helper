@echo off
chcp 949 >nul
cd /d "%~dp0"
title 주차등록 자동화 도우미
set "PORT=4173"
set "URL=http://127.0.0.1:%PORT%"

REM 사전 점검
if exist "%~dp0.node\node.exe" set "PATH=%~dp0.node;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo [오류] 먼저 '설치.bat'을 실행하세요.
  pause & exit /b 1
)
if not exist "node_modules" (
  echo [안내] 처음이시군요. 먼저 '설치.bat'을 실행하세요.
  pause & exit /b 1
)

REM 서버가 이미 떠 있으면 재시작 생략
curl -s "%URL%/api/config" >nul 2>nul
if errorlevel 1 (
  echo 서버 시작 중...
  start "Parking Launcher Server" /min cmd /c "node launcher\server.js"
)

REM 서버 대기 (최대 ~20초)
set /a tries=0
:wait
curl -s "%URL%/api/config" >nul 2>nul
if not errorlevel 1 goto ready
set /a tries+=1
if %tries% geq 50 (
  echo [오류] 서버가 시작되지 않았습니다.
  echo        '종료.bat'을 실행한 뒤 다시 시도하세요.
  pause & exit /b 1
)
timeout /t 1 /nobreak >nul
goto wait
:ready

REM Chrome 우선, 없으면 Edge, 둘 다 없으면 기본 브라우저로 '화면 꽉 찬 창' 열기
set "C1=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "C2=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
set "E1=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "E2=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
REM 전용 프로필: 이미 켜 둔 크롬에 얹히면 좁은 창으로 열리므로 따로 띄워 화면에 꽉 채운다
set "FLAGS=--app=%URL% --start-maximized --user-data-dir="%~dp0data\.chrome-profile" --no-first-run --no-default-browser-check --disable-component-update --disable-features=OptimizationGuideOnDeviceModel,OptimizationHints,OptimizationHintsFetching"

if exist "%C1%"      ( start "" "%C1%" %FLAGS%
) else if exist "%C2%" ( start "" "%C2%" %FLAGS%
) else if exist "%E1%" ( start "" "%E1%" %FLAGS%
) else if exist "%E2%" ( start "" "%E2%" %FLAGS%
) else ( start "" "%URL%" )

exit /b 0
