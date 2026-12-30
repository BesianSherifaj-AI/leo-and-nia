# Install the fresh Egg shortcut or the separate Awareness shortcut. Never starts either.
[CmdletBinding()]
param(
    [ValidateNotNullOrEmpty()]
    [string]$PythonWindow,
    [switch]$Awareness,
    [switch]$MigrateSimCloud,
    [ValidateNotNullOrEmpty()]
    [string]$DesktopDirectory = [Environment]::GetFolderPath('DesktopDirectory')
)
$ErrorActionPreference = 'Stop'
$directory = Get-Item -LiteralPath $DesktopDirectory
if (-not $directory.PSIsContainer -or $directory.PSProvider.Name -ne 'FileSystem') {
    throw 'An existing desktop directory is required.'
}
$icon = Join-Path $PSScriptRoot 'LeoNia.ico'
if ($Awareness -or $PythonWindow) {
    if ($MigrateSimCloud) { throw 'Migration is only available for the fresh Egg shortcut.' }
    if (-not $PythonWindow) {
        $PythonWindow = Join-Path $PSScriptRoot '.venv\Scripts\pythonw.exe'
        if (-not (Test-Path -LiteralPath $PythonWindow)) {
            $PythonWindow = Join-Path (Split-Path -Parent (Get-Command python.exe).Source) 'pythonw.exe'
        }
    }
    $entry = (Get-Item -LiteralPath $PythonWindow).FullName
    if ((Split-Path $entry -Leaf) -ne 'pythonw.exe') { throw 'Expected a pythonw.exe interpreter.' }
    $scriptPath = Join-Path $PSScriptRoot 'Start-Awareness.py'
    $arguments = '-B -X utf8 "' + $scriptPath + '" --desktop'
    $label = 'Leo & Nia Awareness.lnk'
    $description = 'Start the Awareness room with local models.'
} else {
    $entry = Join-Path $PSScriptRoot 'Start Leo and Nia.cmd'
    $scriptPath = Join-Path $PSScriptRoot 'egg\server.py'
    $arguments = ''
    $label = 'Leo & Nia.lnk'
    $description = 'Continue your last Leo and Nia world in Manual mode; a fresh one starts if none is saved.'
}
foreach ($path in @($entry, $icon, $scriptPath)) {
    $file = Get-Item -LiteralPath $path
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Install from the application folder with its original launcher, icon and server.'
    }
}
$link = Join-Path $directory.FullName $label
$shell = New-Object -ComObject WScript.Shell
function Test-EggShortcut($item) {
    return ($item.TargetPath -eq $entry -and $item.Arguments -ceq $arguments -and
            $item.WorkingDirectory -eq $PSScriptRoot -and $item.IconLocation -eq ($icon + ',0'))
}

$previous = $null
$backup = $null
if (Test-Path -LiteralPath $link) {
    $file = Get-Item -LiteralPath $link -Force
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing to replace a redirected shortcut or folder.'
    }
    $previous = (Get-FileHash -LiteralPath $link -Algorithm SHA256).Hash
    $old = $shell.CreateShortcut($link)
    if (Test-EggShortcut $old) {
        return [pscustomobject]@{Shortcut=$link; Target=$entry; Backup=$null; Changed=$false}
    }
    $legacy = $old.WorkingDirectory
    $known = ($label -eq 'Leo & Nia.lnk' -and $legacy -match '^[A-Z]:\\SIM-Cloud\z' -and
              $old.TargetPath -match '^[A-Z]:\\(?:[^\\]+\\)*pythonw\.exe\z' -and
              $old.Arguments -ceq ('-B -X utf8 "' + $legacy + '\Start-Awareness.py" --desktop') -and
              $old.IconLocation -eq ($legacy + '\LeoNia.ico,0'))
    if (-not $known) { throw 'A different Leo & Nia shortcut exists. It was left unchanged.' }
    if (-not $MigrateSimCloud) {
        throw 'SIM-Cloud shortcut left unchanged. Use -MigrateSimCloud only after approving its replacement.'
    }
}

$id = [guid]::NewGuid().ToString('N')
$stage = Join-Path $directory.FullName ("LeoNia-$id.lnk")
try {
    $new = $shell.CreateShortcut($stage)
    $new.TargetPath = $entry
    $new.Arguments = $arguments
    $new.WorkingDirectory = $PSScriptRoot
    $new.Description = $description
    $new.IconLocation = $icon + ',0'
    $new.Save()
    if (-not (Test-EggShortcut ($shell.CreateShortcut($stage)))) { throw 'Shortcut verification failed.' }
    if ($previous) {
        if ((Get-FileHash -LiteralPath $link -Algorithm SHA256).Hash -ne $previous) {
            throw 'The desktop shortcut changed during installation.'
        }
        $backup = "$link.$id.bak"
        [IO.File]::Replace($stage, $link, $backup)
        if ((Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash -ne $previous) {
            throw 'The backup differs from the original shortcut. Keep both files for review.'
        }
    } else {
        [IO.File]::Move($stage, $link)
    }
    if (-not (Test-EggShortcut ($shell.CreateShortcut($link)))) { throw 'Installed shortcut verification failed.' }
    [pscustomobject]@{Shortcut=$link; Target=$entry; Backup=$backup; Changed=$true}
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Force }
}
