@echo off
rem Crea "LaserPuzzle-<versione>.exe" a partire da "LaserPuzzle.html"
cd /d "%~dp0"
set /p V=<versione.txt
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 /out:"..\LaserPuzzle-%V%.exe" /win32icon:icona.ico /resource:"..\LaserPuzzle.html",app.html /r:System.Windows.Forms.dll LaserPuzzle.cs Versione.cs
if errorlevel 1 (echo Errore: exe non creato.& exit /b 1)
echo Creato LaserPuzzle-%V%.exe
if not "%1"=="auto" pause
