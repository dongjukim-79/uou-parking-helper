@echo off
chcp 949 >nul
cd /d "%~dp0"
title 주차등록 자동화 도우미 - 최초 설치

echo ============================================
echo    주차등록 자동화 도우미 - 최초 설치 (1회만 실행)
echo ============================================
echo.

REM Node.js: 없으면 공식 배포본을 받아 이 폴더 안(.node)에만 둔다
if exist "%~dp0.node\node.exe" set "PATH=%~dp0.node;%PATH%"
if defined PARKING_FORCE_NODE goto getnode
where node >nul 2>nul
if errorlevel 1 goto getnode
node -e "process.exit(parseInt(process.versions.node)>=20?0:1)"
if errorlevel 1 goto getnode
goto nodeok
:getnode
echo Node.js 받는 중... (약 30MB)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\get-node.ps1" "%~dp0."
if errorlevel 1 (
  echo [오류] Node.js를 받지 못했습니다. 인터넷 연결을 확인하고 다시 실행하세요.
  pause
  exit /b 1
)
set "PATH=%~dp0.node;%PATH%"
:nodeok
for /f "delims=" %%v in ('node -v') do echo  - Node.js %%v
echo.

echo [1/2] 의존성 설치 중... (1~2분, 인터넷 필요)
call npm ci --omit=dev --no-fund --no-audit
if errorlevel 1 (
  echo [오류] npm install 실패. 인터넷 연결을 확인하세요.
  pause
  exit /b 1
)
echo.

echo [2/2] 자동화용 브라우저(Chromium) 다운로드 중... (~150MB)
call npx playwright install --no-shell chromium
if errorlevel 1 (
  echo [오류] 브라우저 설치 실패. 인터넷 연결을 확인하세요.
  pause
  exit /b 1
)
echo.

REM 바탕화면에 '주차등록 자동화 도우미' 바로가기 생성
echo 바탕화면 바로가기 생성 중...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\make-shortcut.ps1" "%~dp0." "주차등록 자동화 도우미" "시작.bat"
if errorlevel 1 echo [안내] 바로가기를 만들지 못했습니다. 이 폴더의 '시작.bat'으로 실행하세요.

echo.
echo ============================================
echo    설치 완료!
echo    바탕화면의 '주차등록 자동화 도우미' 아이콘 또는
echo    이 폴더의 '시작.bat' 으로 실행하세요.
echo ============================================
echo.
pause
