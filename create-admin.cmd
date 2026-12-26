@echo off
rem Creates an admin account for the website and the app. Needs web\.env.local (see the README).
cd /d "%~dp0web"
call npm run --silent create-admin
pause
