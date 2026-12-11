# Installs the "עזרה מאילן" desktop shortcut on the parents' computer (Hebrew window, no console).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

# any unexpected error: show it in a window and keep a log, instead of closing silently
trap {
    $msg = "$($_.Exception.Message)`n(שורה $($_.InvocationInfo.ScriptLineNumber))"
    try { Set-Content -Path (Join-Path $env:TEMP 'IlanHelp-install-error.txt') -Value $msg -Encoding UTF8 } catch {}
    [void][System.Windows.Forms.MessageBox]::Show("ההתקנה נעצרה בגלל שגיאה:`n`n$msg", 'עזרה מאילן – התקנה', 'OK', 'Error')
    exit 1
}

$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dest = Join-Path $env:LOCALAPPDATA 'IlanHelp'
$cfgPath = Join-Path $dest 'config.json'

function Msg($text, $icon = 'Information') {
    [void][System.Windows.Forms.MessageBox]::Show($text, 'עזרה מאילן – התקנה', 'OK', $icon, 'Button1',
        ([System.Windows.Forms.MessageBoxOptions]::RightAlign -bor [System.Windows.Forms.MessageBoxOptions]::RtlReading))
}

if (-not (Test-Path (Join-Path $src 'help.ps1'))) {
    Msg "לא נמצאו קבצי ההתקנה.`nצריך קודם לחלץ את קובץ ה-ZIP (לחיצה ימנית ← חלץ הכל) ולהפעיל את install.cmd מתוך התיקייה שחולצה." 'Warning'
    return
}

# defaults: existing config, otherwise the shared topic
$old = $null
if (Test-Path $cfgPath) { try { $old = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch {} }
function Def($name, $fallback) { if ($old -and $old.$name) { "$($old.$name)" } else { $fallback } }

# ---------- the form ----------
$font = New-Object System.Drawing.Font('Segoe UI', 13)
$form = New-Object System.Windows.Forms.Form
$form.Text = 'עזרה מאילן – התקנה במחשב'
$form.RightToLeft = 'Yes'; $form.RightToLeftLayout = $true
$form.StartPosition = 'CenterScreen'; $form.FormBorderStyle = 'FixedDialog'; $form.MaximizeBox = $false
$form.ClientSize = New-Object System.Drawing.Size 620, 520
$form.BackColor = [System.Drawing.Color]::FromArgb(255, 248, 241)
$form.Font = $font
$iconFile = Join-Path $src 'icon.ico'
if (Test-Path $iconFile) { $form.Icon = New-Object System.Drawing.Icon $iconFile }

$title = New-Object System.Windows.Forms.Label
$title.Text = 'הגדרת הקיצור "עזרה מאילן"'
$title.Font = New-Object System.Drawing.Font('Segoe UI', 17, [System.Drawing.FontStyle]::Bold)
$title.Location = New-Object System.Drawing.Point 20, 15; $title.Size = New-Object System.Drawing.Size 580, 40
$form.Controls.Add($title)

$fields = [ordered]@{
    name        = @('השם שיופיע בהתראות', (Def 'name' 'אבא ואמא'), 'rtl')
    helperName  = @('שם העוזר', (Def 'helperName' 'אילן'), 'rtl')
    helperPhone = @('הטלפון שלך', (Def 'helperPhone' ''), 'ltr')
    topic       = @('נושא ההתראות ב-ntfy', (Def 'topic' 'ilan-help-ckr2uyyd3nt2'), 'ltr')
    anydeskId   = @('מזהה AnyDesk (אפשר להשאיר ריק)', (Def 'anydeskId' ''), 'ltr')
}
$boxes = @{}
$y = 70
foreach ($k in $fields.Keys) {
    $l = New-Object System.Windows.Forms.Label
    $l.Text = $fields[$k][0]; $l.Location = New-Object System.Drawing.Point 20, $y; $l.Size = New-Object System.Drawing.Size 580, 26
    $form.Controls.Add($l)
    $t = New-Object System.Windows.Forms.TextBox
    $t.Text = $fields[$k][1]; $t.Location = New-Object System.Drawing.Point 20, ($y + 27); $t.Size = New-Object System.Drawing.Size 580, 32
    if ($fields[$k][2] -eq 'ltr') { $t.RightToLeft = 'No' }
    $form.Controls.Add($t); $boxes[$k] = $t
    $y += 70
}

$chk = New-Object System.Windows.Forms.CheckBox
$chk.Text = 'לשלוח הודעת בדיקה בסוף'; $chk.Checked = $true
$chk.Location = New-Object System.Drawing.Point 20, ($y + 2); $chk.Size = New-Object System.Drawing.Size 400, 30
$form.Controls.Add($chk)

$ok = New-Object System.Windows.Forms.Button
$ok.Text = 'התקנה'; $ok.Font = New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)
$ok.Size = New-Object System.Drawing.Size 200, 50; $ok.Location = New-Object System.Drawing.Point 20, ($y + 42)
$ok.BackColor = [System.Drawing.Color]::FromArgb(46, 158, 106); $ok.ForeColor = 'White'; $ok.FlatStyle = 'Flat'
$ok.DialogResult = 'OK'
$form.Controls.Add($ok); $form.AcceptButton = $ok

$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = 'ביטול'; $cancel.Size = New-Object System.Drawing.Size 120, 50; $cancel.Location = New-Object System.Drawing.Point 240, ($y + 42)
$cancel.DialogResult = 'Cancel'
$form.Controls.Add($cancel); $form.CancelButton = $cancel

if ($form.ShowDialog() -ne 'OK') { return }

$cfg = [ordered]@{}
foreach ($k in $fields.Keys) { $cfg[$k] = $boxes[$k].Text.Trim() }
if (-not $cfg.name) { $cfg.name = 'אבא ואמא' }
if (-not $cfg.helperName) { $cfg.helperName = 'אילן' }
if (-not $cfg.topic) { Msg 'צריך למלא את נושא ההתראות.' 'Warning'; return }

try {
    # files
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Copy-Item (Join-Path $src 'help.ps1'), (Join-Path $src 'icon.ico') $dest -Force
    Get-ChildItem $dest | Unblock-File
    [IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))

    # desktop shortcut
    $desktop = [Environment]::GetFolderPath('Desktop')
    $sh = New-Object -ComObject WScript.Shell
    $s = $sh.CreateShortcut((Join-Path $desktop 'עזרה מאילן.lnk'))
    $s.TargetPath = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
    $s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dest\help.ps1`""
    $s.IconLocation = "$dest\icon.ico"
    $s.WorkingDirectory = $dest
    $s.Description = 'שליחת בקשת עזרה'
    $s.Save()
} catch {
    Msg "ההתקנה נכשלה:`n$($_.Exception.Message)" 'Error'
    return
}

$summary = "✅ הקיצור ""עזרה מאילן"" נוסף לשולחן העבודה."

# test notification
if ($chk.Checked) {
    $out = & powershell -NoProfile -ExecutionPolicy Bypass -File "$dest\help.ps1" -Test 2>&1 | Out-String
    if ($out -match 'test notification sent') { $summary += "`n✅ הודעת בדיקה נשלחה – כדאי לוודא שהיא הגיעה לטלפון." }
    else { $summary += "`n⚠️ הודעת הבדיקה לא נשלחה. כדאי לבדוק שיש אינטרנט ושנושא ההתראות נכון." }
}

# AnyDesk check
$any = @("${env:ProgramFiles(x86)}\AnyDesk\AnyDesk.exe", "$env:ProgramFiles\AnyDesk\AnyDesk.exe") | Where-Object { Test-Path $_ }
if (-not $any) { $summary += "`n`n⚠️ AnyDesk לא מותקן במחשב. אחרי שתלחצו אישור ייפתח דף ההורדה – צריך להתקין אותו (ולא רק להפעיל)." }

Msg $summary
if (-not $any) { Start-Process 'https://anydesk.com/en/downloads/windows' }
