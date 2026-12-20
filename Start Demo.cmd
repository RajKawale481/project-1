@echo off
cd /d "%~dp0"
echo ESPDesk demo is starting.
echo Open http://localhost:8787 in your browser when the server is ready.
echo Keep this window open while using ESPDesk.
node server.js --demo
pause
