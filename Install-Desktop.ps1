# Create one shortcut without starting the controller, browser or models.
[CmdletBinding()]
param([string]$PythonWindow)
$ErrorActionPreference = 'Stop'
if (-not $PythonWindow) {
    $PythonWindow = Join-Path $PSScriptRoot '.venv\Scripts\pythonw.exe'
    if (-not (Test-Path -LiteralPath $PythonWindow)) {
        $PythonWindow = Join-Path (Split-Path -Parent (Get-Command python.exe).Source) 'pythonw.exe'
    }
}
$PythonWindow = (Get-Item -LiteralPath $PythonWindow).FullName
$entry = (Get-Item -LiteralPath (Join-Path $PSScriptRoot 'Start-Awareness.py')).FullName
$icon = (Get-Item -LiteralPath (Join-Path $PSScriptRoot 'LeoNia.ico')).FullName
$link = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Leo & Nia.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
if (Test-Path -LiteralPath $link) {
    if ($shortcut.Arguments -ne ('-B -X utf8 "' + $entry + '" --desktop')) {
        throw 'A different Leo & Nia shortcut already exists. It was left unchanged.'
    }
    Copy-Item -LiteralPath $link -Destination (Join-Path $PSScriptRoot ('shortcut-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.bak'))
}
$shortcut.TargetPath = $PythonWindow
$shortcut.Arguments = '-B -X utf8 "' + $entry + '" --desktop'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Description = 'Play locally with Leo and Nia. Save and offload from the room or taskbar.'
$shortcut.IconLocation = $icon + ',0'
$shortcut.Save()
$check = $shell.CreateShortcut($link)
if ($check.TargetPath -ne $PythonWindow -or $check.Arguments -ne $shortcut.Arguments -or
    $check.WorkingDirectory -ne $PSScriptRoot -or $check.IconLocation -notlike '*LeoNia.ico*') {
    throw 'Shortcut verification failed.'
}
Get-Item -LiteralPath $link | Select-Object FullName,Length
