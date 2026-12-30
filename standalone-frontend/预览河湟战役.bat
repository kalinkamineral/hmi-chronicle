@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在从瓜州开局推演两线战争。出现隔离推演地址后，请打开 http://127.0.0.1:19933/hehuang
node serve.mjs --hehuang
pause
