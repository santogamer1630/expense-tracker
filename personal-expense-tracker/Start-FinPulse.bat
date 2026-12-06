@echo off
cd /d "%~dp0"
echo Starting Personal Expense Tracker (Desktop + Mobile LAN)...
start "" http://localhost:5173
npm run dev -- --host --port 5173
