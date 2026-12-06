@echo off
chcp 65001 >nul
title 亚乐修图 - 一键推送到 GitHub 自动打包 iOS IPA
set "PATH=D:\Antigravity\Tools\mingit\cmd;D:\Antigravity\Tools\node-v22.14.0-win-x64;%PATH%"
cd /d "%~dp0"

echo ========================================================
echo         亚乐修图 · 推送至 GitHub 云端自动构建 .ipa
echo ========================================================

git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 (
    git init -b main
)

git remote get-url origin >nul 2>&1
if errorlevel 1 (
    echo.
    echo 请先在 GitHub 网页新建一个空仓库（建议名称: LumixEdit，公开仓库可免费无限使用 macOS 云编译）
    set /p REPO_URL="请粘贴你的 GitHub 仓库地址 (例如 https://github.com/你的用户名/LumixEdit.git): "
    git remote add origin "%REPO_URL%"
)

git add -A
git commit -m "chore: update YalePhotoEdit studio" >nul 2>&1
echo.
echo 正在推送代码到 GitHub main 分支...
git branch -M main
git push -u origin main

echo.
echo ========================================================
echo 推送完成！请打开你的 GitHub 仓库页面 -> 点击顶部 [Actions] 标签页：
echo 约等待 3~5 分钟编译完成后，点进最新的构建记录，
echo 在页面底部 [Artifacts] 下载 "YalePhotoEdit-iOS-IPA" 解压即可获得 .ipa 文件！
echo ========================================================
pause
