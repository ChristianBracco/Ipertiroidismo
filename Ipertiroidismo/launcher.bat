@echo off
chcp 65001 >nul
title 🩻 IPERTIROIDISMO SERVER
cls

echo set SHARE=\\SRV-FS1S.sanluigi.local\FS1S\MEDNUC\FISICI\SONDA\Ipertiroidismo-main\Ipertiroidismo-main

echo ==============================================
echo          STARTING IPERTIROIDISMO SERVER
echo ==============================================
echo.

REM 🔄 Mappatura R:
net use R: >nul 2>&1
if errorlevel 1 (
    echo 🔗 Mappo R:...
    net use R: "%SHARE%" /persistent:no >nul
)
echo 🟢 R: pronto
echo.

REM ============================================================
REM  VARIABILI D'AMBIENTE PER IL SERVER
REM ============================================================
set APP_ROOT=R:\
set PUBLIC_DIR=R:\public
set DB_PATH=R:\dosimetria.db

echo ROOT       = %APP_ROOT%
echo PUBLIC_DIR = %PUBLIC_DIR%
echo DB_PATH    = %DB_PATH%
echo.

REM 🔎 Controllo se bun.exe e server.js esistono
if not exist R:\bun.exe (
    echo ❌ ERRORE: bun.exe non trovato in R:\
    pause
    exit /b
)
if not exist R:\server.js (
    echo ❌ ERRORE: server.js non trovato in R:\
    pause
    exit /b
)

echo 🚀 Avvio server...
start "" /D "R:\" R:\bun.exe run R:\server.js

timeout /t 3 >nul

echo 🌐 Apro la pagina web...
start "" "http://localhost:3000"

echo.
echo ============================================
echo   SERVER ATTIVO - ACCESSO MULTI-UTENTE
echo ============================================
echo.
echo Da questa macchina: http://localhost:3000
echo.
echo Da altre postazioni in rete:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
    echo   http://%%a:3000
)
echo.
echo ============================================
echo NON CHIUDERE QUESTA FINESTRA
echo Il server resta attivo per tutti gli utenti
echo ============================================
echo.
pause