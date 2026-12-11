# Generates the PNG app icons with System.Drawing (no external tools).
# Look: the app's station sign. Cobalt plate, white "N&N", one signal-yellow bar. Flat colours, no gradient.
# Usage: powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\icons'

$cobalt = [System.Drawing.Color]::FromArgb(255, 31, 60, 136)   # --sign   #1f3c88
$white  = [System.Drawing.Color]::FromArgb(255, 255, 255, 255)
$yellow = [System.Drawing.Color]::FromArgb(255, 255, 204, 0)   # --signal #ffcc00

# Bahnschrift ships with Windows 10/11 and is drawn from DIN road and rail signs; fall back to Arial.
$family = 'Arial'
foreach ($f in 'Bahnschrift SemiBold Condensed', 'Bahnschrift', 'Arial') {
  if ([System.Drawing.FontFamily]::Families | Where-Object Name -eq $f) { $family = $f; break }
}

function New-RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = 2 * $r
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# $frame: draw the sign's white border (not on the maskable icon, whose corners get cut by a circle).
# $zone: share of the icon the artwork may use (maskable icons must stay inside the middle 80%).
function New-Icon([int]$size, [string]$file, [bool]$frame, [double]$zone) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'; $g.PixelOffsetMode = 'HighQuality'
  $g.Clear($cobalt)

  if ($frame) {
    $inset = $size * 0.085; $w = $size - 2 * $inset
    $pen = New-Object System.Drawing.Pen $white, ([float]($size * 0.03))
    $path = New-RoundRect $inset $inset $w $w ($size * 0.06)
    $g.DrawPath($pen, $path)
  }

  $s = $size * $zone; $o = ($size - $s) / 2
  # Monogram, centred a little above the middle
  $font = New-Object System.Drawing.Font $family, ([float]($s * 0.46)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat; $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
  $txt = New-Object System.Drawing.SolidBrush $white
  $g.DrawString('N&N', $font, $txt, (New-Object System.Drawing.RectangleF ([float]$o), ([float]($o + $s * 0.14)), ([float]$s), ([float]($s * 0.50))), $fmt)
  # Signal-yellow bar underneath, like the active tab
  $bar = New-Object System.Drawing.SolidBrush $yellow
  $g.FillRectangle($bar, [float]($o + $s * 0.18), [float]($o + $s * 0.66), [float]($s * 0.64), [float]($s * 0.085))

  $g.Dispose()
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

New-Icon 180 'apple-touch-icon.png' $true 0.80
New-Icon 192 'icon-192.png' $true 0.80
New-Icon 512 'icon-512.png' $true 0.80
New-Icon 512 'icon-maskable-512.png' $false 0.66
Write-Host "Icons written to $((Resolve-Path $out).Path) using $family"
