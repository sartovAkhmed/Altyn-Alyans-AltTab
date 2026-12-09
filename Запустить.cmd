@echo off
chcp 65001 >nul
title Вахтовые лагеря - сервер
cd /d "%~dp0app"
where node >nul 2>nul || (echo Нужен Node.js 22.5 или новее: https://nodejs.org & pause & exit /b 1)
if not exist node_modules (echo Устанавливаю зависимости... & call npm install)
if not exist client\dist\index.html (echo Собираю интерфейс... & call npm run build)
echo.
echo Сервер: http://localhost:8080   Концепция: http://localhost:8080/concept/
echo Не закрывайте это окно, пока идёт показ. Остановить сервер: закрыть окно.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://localhost:8080"
node server/index.js
pause
