@echo off
setlocal enabledelayedexpansion
title Avvio Server Ipertiroidismo Database
cls

:: 📁 Path del .bat
set "ROOT=%~dp0"
cd /d "%ROOT%"

echo ===========================================
echo   AVVIO SERVER IPERTIROIDISMO DB
echo ===========================================
echo Cartella di lavoro: %ROOT%
echo.

:: 🔍 Controllo exe
if not exist "ipertiroidismoDBServer.exe" (
    echo ERRORE: exe non trovato!
    pause
    exit /b
)

:: 🧹 Pulisci log
if exist server_log.txt del server_log.txt

echo Avvio server...
start "" /B ipertiroidismoDBServer.exe > server_log.txt 2>&1

echo Attendo disponibilita server...
echo.

set wait_seconds=0
set max_wait=60

:waitloop
timeout /t 2 > nul
set /a wait_seconds+=2

:: 🔥 VERSIONE SEMPLICE (NO ^, NO BUG)
powershell -command "try { (Invoke-WebRequest http://localhost:3000 -UseBasicParsing).StatusCode } catch { exit 1 }" >nul 2>&1

if !errorlevel! == 0 goto server_ready

if !wait_seconds! GEQ !max_wait! (
    echo ERRORE: server non disponibile dopo %max_wait% secondi
    echo Controlla server_log.txt
    pause
    exit /b
)

goto waitloop

:server_ready
echo Server avviato!
start "" msedge.exe http://localhost:3000

echo.
echo Monitoraggio attivo...
echo.

:monitor
timeout /t 5 > nul

powershell -command "try { (Invoke-WebRequest http://localhost:3000 -UseBasicParsing).StatusCode } catch { exit 1 }" >nul 2>&1

if !errorlevel! == 0 goto monitor

echo.
echo Server terminato
pause