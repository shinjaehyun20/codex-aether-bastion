@echo off
setlocal EnableExtensions DisableDelayedExpansion
where.exe node.exe >nul 2>&1
if errorlevel 1 goto no_node
node.exe "%~dp0scripts\windows-server.mjs" start
set "aether_rc=%errorlevel%"
if not "%aether_rc%"=="0" if not defined AETHER_NO_PAUSE pause
exit /b %aether_rc%
:no_node
echo Aether: Node.js 20.19+ ^(20.x^) or 22.12+ must be on PATH.
if not defined AETHER_NO_PAUSE pause
exit /b 1
