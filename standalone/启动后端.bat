@echo off
setlocal
pushd "%~dp0" || exit /b 1
node --env-file-if-exists=.env server.cjs
if errorlevel 1 pause
popd
endlocal
