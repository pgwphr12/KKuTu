@echo off
setlocal
pushd "%~dp0Server\lib" || exit /b 1
call npm ci
set "rc=%errorlevel%"
popd
exit /b %rc%
