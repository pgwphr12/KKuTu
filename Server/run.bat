@echo off
setlocal
cd /d "%~dp0lib" || exit /b 1
if not defined KKUTU_SESSION_SECRET (
  echo Set KKUTU_SESSION_SECRET in the parent terminal before running.
  exit /b 1
)
if not exist sub\global.json exit /b 1
if not exist sub\auth.json exit /b 1
start "KKuTu Game" node Game/cluster.js 0 1
start "KKuTu Web" node Web/cluster.js 1
