@echo off
title TikTok chat for Leo and Nia
cd /d "%~dp0" || exit /b 1
rem Reads your TikTok live comments and hands every "!" comment to Leo and Nia. Start the game first.
py -3.11 -X utf8 egg\tiktok_chat.py %*
pause
