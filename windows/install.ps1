# Installs the "עזרה מאילן" desktop shortcut on the parents' computer.
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dest = Join-Path $env:LOCALAPPDATA 'IlanHelp'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item (Join-Path $src 'help.ps1'), (Join-Path $src 'icon.ico') $dest -Force
Get-ChildItem $dest | Unblock-File

# defaults: existing config, otherwise the shared topic
$cfgPath = Join-Path $dest 'config.json'
$old = if (Test-Path $cfgPath) { Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json } else { $null }
function Ask($prompt, $default) {
    $v = Read-Host "$prompt [$default]"
    if ([string]::IsNullOrWhiteSpace($v)) { return $default } else { return $v.Trim() }
}

Write-Host ''
Write-Host '=== Ilan Help - computer setup ===' -ForegroundColor Cyan
Write-Host 'Press Enter to keep the value in [brackets].'
Write-Host ''
$cfg = [ordered]@{
    name        = Ask 'Name shown in notifications' $(if ($old) { $old.name } else { 'אבא ואמא' })
    helperName  = Ask 'Helper name' $(if ($old) { $old.helperName } else { 'אילן' })
    helperPhone = Ask 'Your phone number' $(if ($old) { $old.helperPhone } else { '' })
    topic       = Ask 'ntfy topic' $(if ($old) { $old.topic } else { 'ilan-help-ckr2uyyd3nt2' })
    anydeskId   = Ask 'AnyDesk ID (empty = detect automatically)' $(if ($old) { $old.anydeskId } else { '' })
}
[IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))

# desktop shortcut
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'עזרה מאילן.lnk'
$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dest\help.ps1`""
$s.IconLocation = "$dest\icon.ico"
$s.WorkingDirectory = $dest
$s.Description = 'שליחת בקשת עזרה לאילן'
$s.Save()
Write-Host ''
Write-Host "Shortcut created on the desktop." -ForegroundColor Green

# AnyDesk check
$any = @("${env:ProgramFiles(x86)}\AnyDesk\AnyDesk.exe", "$env:ProgramFiles\AnyDesk\AnyDesk.exe") | Where-Object { Test-Path $_ }
if (-not $any) {
    Write-Host 'AnyDesk is not installed - opening the download page. Install it (not just run it).' -ForegroundColor Yellow
    Start-Process 'https://anydesk.com/en/downloads/windows'
}

Write-Host ''
if ((Read-Host 'Send a test notification now? (y/n)') -match '^[yY]') {
    & powershell -NoProfile -ExecutionPolicy Bypass -File "$dest\help.ps1" -Test
}
Write-Host ''
Write-Host 'Done.' -ForegroundColor Green
