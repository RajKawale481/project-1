@echo off
cd /d "%~dp0"
echo Enter the COM port shown in Arduino IDE, for example COM3.
set /p ESPPORT=COM port: 
node server.js --port "%ESPPORT%"
pause
