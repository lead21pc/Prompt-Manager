@echo off
rem Opens PromptManager from this source folder. The steps are in desktop\launch.mjs.
title PromptManager
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo PromptManager can Node.js 22.13 tro len. Tai o https://nodejs.org roi chay lai file nay.
  echo PromptManager needs Node.js 22.13 or later. Get it from https://nodejs.org, then run this file again.
  pause
  exit /b 1
)
node desktop\launch.mjs %*
if errorlevel 1 (
  pause
  exit /b 1
)
