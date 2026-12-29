# No application, interpreter, desktop shortcut, or legacy installation is used.
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot ('test-' + [guid]::NewGuid().ToString('N'))
$app = Join-Path $root 'Test Egg & friends'
$desk = Join-Path $root 'Fake desktop'
$installer = Join-Path $app 'Install-Desktop.ps1'
$link = Join-Path $desk 'Leo & Nia.lnk'
$python = Join-Path $app '.venv\Scripts\pythonw.exe'
$legacy = $env:SystemDrive + '\SIM-Cloud'
$shell = New-Object -ComObject WScript.Shell
function Assert-EggDesktop($value, $message) { if (-not $value) { throw $message } }
function Assert-EggRefusal($options, $message) {
    $before = (Get-FileHash -LiteralPath $link).Hash
    $failure = ''
    try { $null = & $installer -DesktopDirectory $desk @options } catch { $failure = $_.Exception.Message }
    Assert-EggDesktop ($failure -like $message) "Wrong refusal [$failure] for [$message]"
    Assert-EggDesktop ((Get-FileHash -LiteralPath $link).Hash -eq $before) 'Unexpected shortcut modification'
}
function Set-TestLegacyLink($folder, $key, $value) {
    $fixture = $shell.CreateShortcut($link)
    $fixture.TargetPath = $python
    $fixture.WorkingDirectory = $folder
    $fixture.IconLocation = $folder + '\LeoNia.ico,0'
    $fixture.Arguments = '-B -X utf8 "' + $folder + '\Start-Awareness.py" --desktop'
    if ($key) { $fixture.$key = $value }
    $fixture.Save()
}
New-Item -ItemType Directory -Path $root | Out-Null
try {
    New-Item -ItemType Directory -Path $desk, (Join-Path $app 'egg'), (Split-Path $python -Parent) | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot '..\..\Install-Desktop.ps1') -Destination $installer
    foreach ($name in 'Start Leo and Nia.cmd', 'LeoNia.ico', 'egg\server.py', '.venv\Scripts\pythonw.exe') {
        [IO.File]::WriteAllText((Join-Path $app $name), '')
    }
    $result = & $installer -DesktopDirectory $desk
    $item = $shell.CreateShortcut($link)
    Assert-EggDesktop ($result.Changed -and -not $result.Backup -and $result.Shortcut -eq $link) 'Fresh install'
    Assert-EggDesktop ($item.TargetPath -eq (Join-Path $app 'Start Leo and Nia.cmd') -and $item.Arguments -ceq '' -and
        $item.WorkingDirectory -eq $app -and $item.IconLocation -eq ($app + '\LeoNia.ico,0')) 'Canonical metadata'
    $hash = (Get-FileHash -LiteralPath $link).Hash
    $same = & $installer -DesktopDirectory $desk
    Assert-EggDesktop (-not $same.Changed -and (Get-FileHash -LiteralPath $link).Hash -eq $hash) 'Repeated install'
    [IO.File]::WriteAllText((Join-Path $app 'Start-Awareness.py'), '')
    $awareness = & $installer -DesktopDirectory $desk -Awareness
    $old = $shell.CreateShortcut((Join-Path $desk 'Leo & Nia Awareness.lnk'))
    Assert-EggDesktop ($awareness.Changed -and $old.TargetPath -eq $python -and
        $old.Arguments -ceq ('-B -X utf8 "' + $app + '\Start-Awareness.py" --desktop')) 'Separate Awareness link'
    $again = & $installer -DesktopDirectory $desk -PythonWindow $python
    Assert-EggDesktop (-not $again.Changed -and (Get-FileHash -LiteralPath $link).Hash -eq $hash) 'PythonWindow compatibility'
    Assert-EggRefusal @{Awareness=$true; MigrateSimCloud=$true} 'Migration is only*'
    Set-TestLegacyLink (Join-Path $app 'SIM-Cloud')
    Assert-EggRefusal @{MigrateSimCloud=$true} 'A different*'
    foreach ($key in 'Arguments','WorkingDirectory','IconLocation','TargetPath') {
        Set-TestLegacyLink $legacy $key (Join-Path $app 'unrelated.exe')
        Assert-EggRefusal @{MigrateSimCloud=$true} 'A different*'
    }
    Set-TestLegacyLink $legacy
    Assert-EggRefusal @{} 'SIM-Cloud shortcut left unchanged*'
    $original = (Get-FileHash -LiteralPath $link).Hash
    $moved = & $installer -DesktopDirectory $desk -MigrateSimCloud
    Assert-EggDesktop ($moved.Changed -and (Get-FileHash -LiteralPath $moved.Backup).Hash -eq $original) 'Verified backup'
    $same = & $installer -DesktopDirectory $desk -MigrateSimCloud
    Assert-EggDesktop (-not $same.Changed -and ($shell.CreateShortcut($link)).TargetPath -eq $item.TargetPath -and
        @(Get-ChildItem -LiteralPath $desk -Force).Count -eq 3) 'One migration, two links, one backup'
    "PASS PowerShell $($PSVersionTable.PSVersion) fresh, repeat, Awareness, PythonWindow, 7 refusals, backup and one-time migration"
} finally {
    $folder = Get-Item -LiteralPath $root -Force
    if ($folder.Parent.FullName -eq $PSScriptRoot -and $folder.Name -match '^test-[a-f0-9]{32}$' -and
        -not ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $folder.FullName -Recurse -Force
    }
}
