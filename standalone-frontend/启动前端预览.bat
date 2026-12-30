@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 幻萌入侵 · 独立游戏前端预览（http://127.0.0.1:18671/）...
echo 若已启动 standalone 后端（18670），将自动直连真实存档与接口；否则自动载入交接包样例预览。
start "" http://127.0.0.1:18671/
node serve.mjs 18671
pause
