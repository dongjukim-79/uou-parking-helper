@echo off
cd /d "%~dp0"
title 주차등록 자동화 도우미 - 최초 설치

echo ============================================
echo    주차등록 자동화 도우미 - 최초 설치 (1회만 실행)
echo ============================================
echo.

REM Node.js 확인
where node >nul 2>nul
if errorlevel 1 (
  echo [오류] Node.js가 설치되어 있지 않습니다.
  echo        https://nodejs.org 에서 LTS 버전을 먼저 설치한 뒤
  echo        이 창을 닫고 다시 실행하세요.
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo  - Node.js %%v 확인됨
echo.

node -e "process.exit(parseInt(process.versions.node)>=20?0:1)"
if errorlevel 1 (
  echo [오류] Node.js 20 이상이 필요합니다. https://nodejs.org 에서 LTS를 설치하세요.
  pause
  exit /b 1
)
echo [1/2] 의존성 설치 중... (1~2분, 인터넷 필요)
call npm ci --omit=dev --no-fund --no-audit
if errorlevel 1 (
  echo [오류] npm install 실패. 인터넷 연결을 확인하세요.
  pause
  exit /b 1
)
echo.

echo [2/2] 자동화용 브라우저(Chromium) 다운로드 중... (~150MB)
call npx playwright install chromium
if errorlevel 1 (
  echo [오류] 브라우저 설치 실패. 인터넷 연결을 확인하세요.
  pause
  exit /b 1
)
echo.

REM 바탕화면에 '주차등록 자동화 도우미' 바로가기 생성
echo 바탕화면 바로가기 생성 중...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\주차등록 자동화 도우미.lnk'); $s.TargetPath='%~dp0시작.bat'; $s.WorkingDirectory='%~dp0'; if (Test-Path '%~dp0build\icon.ico') { $s.IconLocation='%~dp0build\icon.ico' }; $s.Save()" 2>nul

echo.
echo ============================================
echo    설치 완료!
echo    바탕화면의 '주차등록 자동화 도우미' 아이콘 또는
echo    이 폴더의 '시작.bat' 으로 실행하세요.
echo ============================================
echo.
pause
