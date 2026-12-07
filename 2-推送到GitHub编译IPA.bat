@echo off
chcp 65001 >nul
title 亚乐修图 - 全自动云端编译 .ipa 并调起 Sideloadly
set "PATH=D:\Antigravity\Tools\gh\bin;D:\Antigravity\Tools\mingit\cmd;D:\Antigravity\Tools\node-v22.14.0-win-x64;%PATH%"
cd /d "%~dp0"

echo ==============================================================
echo        亚乐修图 · 全自动云端编译 .ipa 并调起 Sideloadly
echo ==============================================================

echo [1/5] 检查 GitHub 登录授权状态...
gh auth status >nul 2>&1
if errorlevel 1 (
    echo 即将打开你的默认浏览器进行 GitHub 一键授权，请按屏幕提示复制 8 位验证码并在网页点击 Authorize...
    gh auth login --hostname github.com --git-protocol https --web -s workflow
    if errorlevel 1 (
        echo 授权未完成，请重试。
        pause
        exit /b 1
    )
)
gh auth setup-git

echo.
echo [2/5] 创建或同步云端 GitHub 仓库并推送源码...
git add -A
git commit -m "chore: sync latest YalePhotoEdit for iOS IPA build" >nul 2>&1
git remote get-url origin >nul 2>&1
if errorlevel 1 (
    gh repo create LumixEdit --public --source=. --remote=origin --push
) else (
    git branch -M main
    git push -u origin main
)

echo.
echo [3/5] 正在等待 GitHub 云端 macOS Xcode 编译 .ipa 安装包（约需 3 ~ 5 分钟）...
timeout /t 8 /nobreak >nul
for /f "delims=" %%i in ('gh run list --workflow=build-ios-ipa.yml --limit 1 --json databaseId --jq ".[0].databaseId"') do set "RUN_ID=%%i"
echo 已捕获云端构建任务 ID: %RUN_ID%
gh run watch %RUN_ID% --exit-status
if errorlevel 1 (
    echo 云端编译出现异常，请在 GitHub 仓库 Actions 页面查看详细日志。
    pause
    exit /b 1
)

echo.
echo [4/5] 编译成功！正在自动下载 .ipa 安装包到本地 release-ipa 目录...
if exist "release-ipa" rmdir /s /q "release-ipa"
mkdir "release-ipa"
gh run download %RUN_ID% -n YalePhotoEdit-iOS-IPA -D "release-ipa"

echo.
echo [5/5] 已下载完成: %~dp0release-ipa\YalePhotoEdit-unsigned.ipa
if exist "%LOCALAPPDATA%\Sideloadly\sideloadly.exe" (
    echo 正在自动启动 Sideloadly 并载入 .ipa 安装包...
    start "" "%LOCALAPPDATA%\Sideloadly\sideloadly.exe" "%~dp0release-ipa\YalePhotoEdit-unsigned.ipa"
) else (
    explorer "%~dp0release-ipa"
)

echo.
echo ==============================================================
echo 全部完成！现在只需用数据线连接 iPhone，在弹出的 Sideloadly 中
echo 输入你的普通 Apple ID 点击 Start 即可签名安装到手机！
echo ==============================================================
pause
