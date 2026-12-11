# "עזרה מאילן" למחשב: שולח לאילן התראה (ntfy) עם צילום מסך ומצב המחשב, ופותח את AnyDesk.
# מופעל מהקיצור בשולחן העבודה. עם -Test נשלחת רק הודעת בדיקה.
param([switch]$Test)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Name Dpi -Namespace Help -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Help.Dpi]::SetProcessDPIAware()

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfg = Get-Content (Join-Path $dir 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$helper = if ($cfg.helperName) { $cfg.helperName } else { 'אילן' }

# ---------- helpers ----------

function Find-AnyDesk {
    foreach ($p in @("${env:ProgramFiles(x86)}\AnyDesk\AnyDesk.exe", "$env:ProgramFiles\AnyDesk\AnyDesk.exe",
                     "$env:USERPROFILE\Downloads\AnyDesk.exe", "$env:USERPROFILE\Desktop\AnyDesk.exe")) {
        if ($p -and (Test-Path $p)) { return $p }
    }
    return $null
}

function Get-AnyDeskId($exe) {
    if ($cfg.anydeskId) { return "$($cfg.anydeskId)" }
    if (-not $exe) { return '' }
    try { return ((& $exe --get-id | Out-String).Trim()) } catch { return '' }
}

function Url($params) {
    $q = ($params.GetEnumerator() | Where-Object { $_.Value } |
          ForEach-Object { $_.Key + '=' + [uri]::EscapeDataString("$($_.Value)") }) -join '&'
    return "https://ntfy.sh/$($cfg.topic)?$q"
}

function Send-Text($title, $message, $priority = 4, $tags = '') {
    $u = Url @{ title = $title; priority = $priority; tags = $tags }
    Invoke-RestMethod -Method Post -Uri $u -Body ([Text.Encoding]::UTF8.GetBytes($message)) `
        -ContentType 'text/plain; charset=utf-8' -TimeoutSec 30 | Out-Null
}

function Send-File($title, $message, $path, $filename) {
    $u = Url @{ title = $title; message = $message; filename = $filename; priority = 4 }
    Invoke-RestMethod -Method Put -Uri $u -InFile $path -ContentType 'image/jpeg' -TimeoutSec 60 | Out-Null
}

function Take-Screenshot {
    $path = Join-Path $env:TEMP 'ilan-help-screen.jpg'
    $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
    $g.Dispose()
    # shrink very large screens so the upload stays fast
    if ($b.Width -gt 2560) {
        $w = 2560; $h = [int]($b.Height * 2560 / $b.Width)
        $small = New-Object System.Drawing.Bitmap $bmp, $w, $h
        $bmp.Dispose(); $bmp = $small
    }
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    $bmp.Dispose()
    return $path
}

function Get-Diag($anydeskId) {
    $lines = @()
    try {
        $d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
        $free = [math]::Round($d.FreeSpace / 1GB, 1); $total = [math]::Round($d.Size / 1GB)
        $lines += "💾 מקום פנוי בכונן C: $free מתוך $total GB" + $(if ($free -lt 10) { ' ⚠️' } else { '' })
    } catch {}
    try {
        $os = Get-CimInstance Win32_OperatingSystem
        $up = (Get-Date) - $os.LastBootUpTime
        $lines += "⏱️ המחשב דלוק כבר: $([int]$up.TotalDays) ימים ו-$($up.Hours) שעות" + $(if ($up.TotalDays -ge 7) { ' (כדאי הפעלה מחדש)' } else { '' })
        $mem = [math]::Round(100 - ($os.FreePhysicalMemory / $os.TotalVisibleMemorySize * 100))
        $lines += "🧠 זיכרון בשימוש: $mem%"
        $ver = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').DisplayVersion
        $lines += "🪟 $($os.Caption) $ver"
    } catch {}
    try {
        $net = (Get-NetConnectionProfile | Select-Object -First 1)
        if ($net) { $lines += "📶 רשת: $($net.Name)" }
    } catch {}
    try {
        $top = Get-Process | Sort-Object CPU -Descending | Select-Object -First 3 -ExpandProperty ProcessName
        $lines += "⚙️ תוכנות כבדות: $($top -join ', ')"
    } catch {}
    if ($anydeskId) { $lines += "🖥️ מזהה AnyDesk: $anydeskId" } else { $lines += "🖥️ AnyDesk לא נמצא במחשב" }
    $lines += "🕒 $(Get-Date -Format 'HH:mm dd/MM')"
    return ($lines -join "`n")
}

# ---------- big friendly window ----------

function New-Window {
    $f = New-Object System.Windows.Forms.Form
    $f.Text = "עזרה מ$helper"
    $f.RightToLeft = 'Yes'; $f.RightToLeftLayout = $true
    $f.StartPosition = 'CenterScreen'; $f.TopMost = $true
    $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false
    $f.ClientSize = New-Object System.Drawing.Size 620, 330
    $f.BackColor = [System.Drawing.Color]::FromArgb(255, 248, 241)
    $iconPath = Join-Path $dir 'icon.ico'
    if (Test-Path $iconPath) { $f.Icon = New-Object System.Drawing.Icon $iconPath }

    $l = New-Object System.Windows.Forms.Label
    $l.Font = New-Object System.Drawing.Font('Segoe UI', 20)
    $l.ForeColor = [System.Drawing.Color]::FromArgb(42, 33, 28)
    $l.Location = New-Object System.Drawing.Point 20, 20
    $l.Size = New-Object System.Drawing.Size 580, 200
    $l.TextAlign = 'MiddleCenter'
    $f.Controls.Add($l)

    $b = New-Object System.Windows.Forms.Button
    $b.Text = 'אישור'
    $b.Font = New-Object System.Drawing.Font('Segoe UI', 20, [System.Drawing.FontStyle]::Bold)
    $b.Size = New-Object System.Drawing.Size 260, 72
    $b.Location = New-Object System.Drawing.Point 180, 236
    $b.BackColor = [System.Drawing.Color]::FromArgb(46, 158, 106); $b.ForeColor = 'White'; $b.FlatStyle = 'Flat'
    $b.Visible = $false
    $b.Add_Click({ $this.FindForm().Close() })
    $f.Controls.Add($b); $f.AcceptButton = $b
    return @{ Form = $f; Label = $l; Button = $b }
}

# ---------- main ----------

$exe = Find-AnyDesk
$id = Get-AnyDeskId $exe

if ($Test) {
    try {
        Send-Text "✅ בדיקה מהמחשב של $($cfg.name)" ("הקיצור במחשב מחובר.`n`n" + (Get-Diag $id)) 3 'white_check_mark'
        Write-Host 'OK - test notification sent.' -ForegroundColor Green
    } catch { Write-Host "FAILED: $_" -ForegroundColor Red }
    return
}

# screenshot first, before our window covers the problem
$shot = $null
try { $shot = Take-Screenshot } catch {}

$w = New-Window
$w.Label.Text = "שולח הודעה ל$helper…"
$w.Form.Add_Shown({
    $w.Form.Refresh()
    $ok = $true
    try {
        Send-Text "🆘 בקשת עזרה מהמחשב של $($cfg.name)" (Get-Diag $id) 5 'sos,computer'
        if ($shot) { Send-File "$($cfg.name) – צילום מסך מהמחשב" 'כך נראה המסך ברגע הלחיצה' $shot 'screen.jpg' }
    } catch { $ok = $false }

    if ($ok) {
        $w.Label.Text = "✅ $helper קיבל הודעה`nויתחבר למחשב בקרוב.`n`nאפשר להשאיר את המחשב דלוק."
        if ($exe) { try { Start-Process $exe } catch {} }
    } else {
        $phone = if ($cfg.helperPhone) { "`n$($cfg.helperPhone)" } else { '' }
        $w.Label.Text = "השליחה לא הצליחה.`nאולי אין אינטרנט?`n`nאפשר להתקשר ל$helper$phone"
    }
    $w.Button.Visible = $true
    $w.Button.Focus()
})
[void]$w.Form.ShowDialog()
if ($shot) { Remove-Item $shot -ErrorAction SilentlyContinue }
