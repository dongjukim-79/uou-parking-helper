@echo off
chcp 949 >nul
title 주차등록 자동화 도우미 종료
REM 4173 포트를 쓰는 서버(node)를 종료
set "found="
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :4173 ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
  set "found=1"
)
if defined found ( echo 프로그램 서버를 종료했습니다. ) else ( echo 실행 중인 프로그램 서버가 없습니다. )
timeout /t 2 /nobreak >nul
