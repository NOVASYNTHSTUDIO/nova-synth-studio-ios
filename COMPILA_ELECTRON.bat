@echo off
cd /d "%~dp0"
echo Cartella: %cd%
echo.

echo === npm install ===
call npm install
if errorlevel 1 goto errore

echo.
echo === Build Electron (in corso, puo' metterci qualche minuto) ===
call npm run electron:build
if errorlevel 1 goto errore

echo.
echo === FATTO ===
echo Apro la cartella release-electron con il nuovo .exe...
explorer "release-electron"
pause
exit /b 0

:errore
echo.
echo *** QUALCOSA E' ANDATO STORTO, leggi sopra cosa dice l'errore ***
pause
exit /b 1
