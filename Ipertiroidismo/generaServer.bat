@echo off
title Build CARDIOGEN Server

echo.
echo ============================================
echo    BUILD SERVER IPERTIROIDISMO - BUN COMPILER
echo ============================================
echo.

REM =========================
REM Verifica presenza bun
REM =========================

where bun >nul 2>nul
IF %ERRORLEVEL% NEQ 0 (
    echo ERRORE: Bun non trovato nel PATH.
    echo Assicurati che bun.exe sia installato o nella cartella corrente.
    pause
    exit /b 1
)



REM =========================
REM Compilazione
REM =========================

echo.
echo Compilazione server.js...
echo.

bun build server.js --compile --outfile ipertiroidismoDBServer.exe

IF %ERRORLEVEL% NEQ 0 (
    echo.
    echo ERRORE durante la compilazione.
    pause
    exit /b 1
)



REM =========================
REM Messaggio finale
REM =========================

echo.
echo ============================================
echo BUILD COMPLETATA CON SUCCESSO
echo ============================================
echo.
echo Eseguibile creato in:
echo ipertiroidismoDBServer.exe
echo.
pause
