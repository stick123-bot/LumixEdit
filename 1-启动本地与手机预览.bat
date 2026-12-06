@echo off
chcp 65001 >nul
title 亚乐修图 - 本地与手机局域网预览服务
set "PATH=D:\Antigravity\Tools\node-v22.14.0-win-x64;%PATH%"
cd /d "%~dp0"

echo ========================================================
echo               亚乐修图 · 本地/手机预览服务
echo ========================================================
echo 正在启动开发服务器...
echo - 电脑浏览器请访问: http://localhost:5173
echo - iPhone 连同一 Wi-Fi 后，用 Safari 打开下方显示的 Network 地址即可真机体验！
echo ========================================================
start "" "http://localhost:5173"
call npm.cmd run dev
pause
