@echo off
rem Opens Prompt Manager from this source folder. The steps are in desktop\launch.mjs.
title Prompt Manager
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Prompt Manager can Node.js 22.13 tro len. Tai o https://nodejs.org roi chay lai file nay.
  echo Prompt Manager needs Node.js 22.13 or later. Get it from https://nodejs.org, then run this file again.
  pause
  exit /b 1
)
node desktop\launch.mjs %*
if errorlevel 1 (
  pause
  exit /b 1
)
