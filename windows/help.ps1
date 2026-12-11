# "עזרה מאילן" למחשב: שולח לאילן התראה (ntfy) עם צילום מסך ומצב המחשב, ופותח את AnyDesk.
# מופעל מהקיצור בשולחן העבודה. עם -Test נשלחת רק הודעת בדיקה.
param([switch]$Test)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Name Dpi -Namespace Help -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Help.Dpi]::SetProcessDPIAware()
Add-Type -Name Mci -Namespace Help -MemberDefinition '[DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern int mciSendString(string cmd, System.Text.StringBuilder ret, int len, System.IntPtr hwnd);'

# any unexpected error: show it instead of closing silently
trap {
    [void][System.Windows.Forms.MessageBox]::Show("משהו השתבש:`n$($_.Exception.Message)", 'עזרה מאילן', 'OK', 'Error')
    exit 1
}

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

function Send-File($title, $message, $path, $filename, $mime = 'image/jpeg') {
    $u = Url @{ title = $title; message = $message; filename = $filename; priority = 4 }
    Invoke-RestMethod -Method Put -Uri $u -InFile $path -ContentType $mime -TimeoutSec 120 | Out-Null
}

# ---------- voice recording (Windows built-in, no extra software) ----------
$script:voicePath = Join-Path $env:TEMP 'ilan-help-voice.wav'
function Mci($cmd) { [void][Help.Mci]::mciSendString($cmd, $null, 0, [IntPtr]::Zero) }
function Start-Rec {
    Remove-Item $script:voicePath -ErrorAction SilentlyContinue
    Mci 'close ilanrec'
    Mci 'open new type waveaudio alias ilanrec'
    Mci 'set ilanrec bitspersample 16 samplespersec 16000 channels 1 bytespersec 32000 alignment 2'
    Mci 'record ilanrec'
}
function Stop-Rec {
    Mci 'stop ilanrec'
    Mci ('save ilanrec "' + $script:voicePath + '"')
    Mci 'close ilanrec'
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
    if ($anydeskId) { $lines += "🖥️ להתחברות ב-AnyDesk: $anydeskId" } else { $lines += "🖥️ AnyDesk לא נמצא במחשב" }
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

# ---------- step 1: what happened? (type / record / just send) ----------
$big = { param($size, $bold) if ($bold) { New-Object System.Drawing.Font('Segoe UI', $size, [System.Drawing.FontStyle]::Bold) } else { New-Object System.Drawing.Font('Segoe UI', $size) } }
$c = New-Object System.Windows.Forms.Form
$c.Text = "עזרה מ$helper"
$c.RightToLeft = 'Yes'; $c.RightToLeftLayout = $true
$c.StartPosition = 'CenterScreen'; $c.TopMost = $true
$c.FormBorderStyle = 'FixedDialog'; $c.MaximizeBox = $false; $c.MinimizeBox = $false
$c.ClientSize = New-Object System.Drawing.Size 640, 500
$c.BackColor = [System.Drawing.Color]::FromArgb(255, 248, 241)
$iconPath = Join-Path $dir 'icon.ico'
if (Test-Path $iconPath) { $c.Icon = New-Object System.Drawing.Icon $iconPath }

$t1 = New-Object System.Windows.Forms.Label
$t1.Text = 'מה קרה?'; $t1.Font = (& $big 22 $true)
$t1.Location = New-Object System.Drawing.Point 20, 12; $t1.Size = New-Object System.Drawing.Size 600, 48
$c.Controls.Add($t1)
$t2 = New-Object System.Windows.Forms.Label
$t2.Text = "אפשר לכתוב, להקליט, או פשוט ללחוץ ""שליחה"""; $t2.Font = (& $big 13 $false)
$t2.ForeColor = [System.Drawing.Color]::FromArgb(111, 100, 92)
$t2.Location = New-Object System.Drawing.Point 20, 62; $t2.Size = New-Object System.Drawing.Size 600, 30
$c.Controls.Add($t2)

$txt = New-Object System.Windows.Forms.TextBox
$txt.Multiline = $true; $txt.ScrollBars = 'Vertical'; $txt.Font = (& $big 17 $false)
$txt.Location = New-Object System.Drawing.Point 20, 98; $txt.Size = New-Object System.Drawing.Size 600, 150
$c.Controls.Add($txt)

$rec = New-Object System.Windows.Forms.Button
$rec.Text = '🎤 להקלטה'; $rec.Font = (& $big 16 $true)
$rec.Location = New-Object System.Drawing.Point 20, 262; $rec.Size = New-Object System.Drawing.Size 250, 62
$rec.BackColor = [System.Drawing.Color]::FromArgb(253, 235, 228); $rec.FlatStyle = 'Flat'
$c.Controls.Add($rec)
$recLbl = New-Object System.Windows.Forms.Label
$recLbl.Font = (& $big 14 $false); $recLbl.Location = New-Object System.Drawing.Point 285, 278; $recLbl.Size = New-Object System.Drawing.Size 335, 32
$c.Controls.Add($recLbl)

$send = New-Object System.Windows.Forms.Button
$send.Text = "שליחה ל$helper"; $send.Font = (& $big 22 $true)
$send.Location = New-Object System.Drawing.Point 20, 340; $send.Size = New-Object System.Drawing.Size 600, 78
$send.BackColor = [System.Drawing.Color]::FromArgb(46, 158, 106); $send.ForeColor = 'White'; $send.FlatStyle = 'Flat'
$send.DialogResult = 'OK'
$c.Controls.Add($send)
$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = 'ביטול'; $cancel.Font = (& $big 13 $false)
$cancel.Location = New-Object System.Drawing.Point 20, 430; $cancel.Size = New-Object System.Drawing.Size 600, 46
$cancel.DialogResult = 'Cancel'
$c.Controls.Add($cancel); $c.CancelButton = $cancel

$script:recording = $false; $script:recSec = 0; $script:hasVoice = $false
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.Add_Tick({
    $script:recSec++
    $recLbl.Text = "מקליט… $($script:recSec) שניות"
    if ($script:recSec -ge 120) { $rec.PerformClick() }
})
$rec.Add_Click({
    if (-not $script:recording) {
        Start-Rec
        $script:recording = $true; $script:recSec = 0; $script:hasVoice = $false
        $rec.Text = '⏹ לסיום'; $recLbl.Text = 'מקליט… מדברים עכשיו'
        $timer.Start()
    } else {
        $timer.Stop(); Stop-Rec
        $script:recording = $false
        $script:hasVoice = (Test-Path $script:voicePath) -and ((Get-Item $script:voicePath).Length -gt 2000)
        $rec.Text = '🎤 להקליט שוב'
        $recLbl.Text = if ($script:hasVoice) { "✅ ההקלטה מוכנה ($($script:recSec) שניות)" } else { 'ההקלטה לא הצליחה – אפשר לכתוב' }
    }
})

$answer = $c.ShowDialog()
if ($script:recording) {
    $timer.Stop(); Stop-Rec; $script:recording = $false
    $script:hasVoice = (Test-Path $script:voicePath) -and ((Get-Item $script:voicePath).Length -gt 2000)
}
if ($answer -ne 'OK') {
    if ($shot) { Remove-Item $shot -ErrorAction SilentlyContinue }
    Remove-Item $script:voicePath -ErrorAction SilentlyContinue
    return
}
$note = $txt.Text.Trim()

# ---------- step 2: send and show the result ----------
$w = New-Window
$w.Label.Text = "שולח הודעה ל$helper…"
$w.Form.Add_Shown({
    $w.Form.Refresh()
    $ok = $true
    try {
        $body = ''
        if ($note) { $body += "✍️ $note`n`n" }
        if ($script:hasVoice) { $body += "🎤 שלחו הקלטה`n" }
        if ($shot) { $body += "🖼️ צילום מסך מצורף`n" }
        Send-Text "🆘 בקשת עזרה מהמחשב של $($cfg.name)" ($body + "`n" + (Get-Diag $id)) 5 'sos,computer'
        if ($shot) { Send-File "$($cfg.name) – צילום מסך מהמחשב" 'כך נראה המסך ברגע הלחיצה' $shot 'screen.jpg' }
        if ($script:hasVoice) { Send-File "$($cfg.name) – הקלטה מהמחשב" "הקלטה ($($script:recSec) שניות)" $script:voicePath 'voice.wav' 'audio/wav' }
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
Remove-Item $script:voicePath -ErrorAction SilentlyContinue
