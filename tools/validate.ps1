# Checks the trip data after you hand-edit it. Run from the app folder:
#   powershell -ExecutionPolicy Bypass -File tools\validate.ps1
# It reports broken JSON, duplicate ids, places outside their city's radius,
# unknown categories or halal statuses, and transfers that point at unknown stops.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$problems = New-Object System.Collections.Generic.List[string]
function Add-Problem($msg) { $script:problems.Add($msg) }

function Read-Json($rel) {
  $path = Join-Path $root $rel
  if (-not (Test-Path $path)) { Add-Problem "$rel is missing"; return $null }
  $text = [IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)
  if ($text.Contains([string][char]0x00C3)) { Add-Problem "$rel looks double-encoded (contains 'A-tilde'): re-save it as UTF-8" }
  try { return $text | ConvertFrom-Json } catch { Add-Problem "$rel is not valid JSON: $($_.Exception.Message)"; return $null }
}

function Get-Km($lat1, $lng1, $lat2, $lng2) {
  $r = 6371.0; $d = [Math]::PI / 180
  $dLat = ($lat2 - $lat1) * $d; $dLng = ($lng2 - $lng1) * $d
  $a = [Math]::Sin($dLat / 2) * [Math]::Sin($dLat / 2) + [Math]::Cos($lat1 * $d) * [Math]::Cos($lat2 * $d) * [Math]::Sin($dLng / 2) * [Math]::Sin($dLng / 2)
  return 2 * $r * [Math]::Asin([Math]::Sqrt($a))
}

$CATEGORIES = 'food', 'sight', 'romantic', 'photo', 'mosque'
$HALAL = 'fully_halal', 'halal_options', 'safe_backup', 'unverified', 'ask', 'not_applicable'
$HOTEL_STATUS = 'booked', 'to_book', 'day_stop', 'placeholder'
$TRANSFER_STATUS = 'booked', 'paid', 'to_book', 'on_the_day', 'no_booking'
$hhmm = '^([01]\d|2[0-3]):[0-5]\d$'

$itin = Read-Json 'data\itinerary.json'
if ($itin) {
  $stopIds = @($itin.stops | ForEach-Object { $_.id })
  $first = $itin.stops[0].start; $last = $itin.stops[-1].end
  $ids = @{}
  $count = 0
  foreach ($s in $itin.stops) {
    if ($s.start -gt $s.end) { Add-Problem "stop $($s.id): start $($s.start) is after end $($s.end)" }
    if ($s.hotel) {
      if ($s.hotel.status -and $HOTEL_STATUS -notcontains $s.hotel.status) { Add-Problem "stop $($s.id): hotel status '$($s.hotel.status)' is not one of $($HOTEL_STATUS -join ', ')" }
      if ($s.hotel.lat) {
        $km = Get-Km $s.center[0] $s.center[1] $s.hotel.lat $s.hotel.lng
        if ($km -gt $s.radius_km) { Add-Problem ("stop {0}: hotel is {1:N1} km from the centre (radius {2} km)" -f $s.id, $km, $s.radius_km) }
      }
    }
    if (-not $s.places) { continue }
    $pf = Read-Json ($s.places -replace '/', '\')
    if (-not $pf) { continue }
    foreach ($p in $pf.places) {
      $count++
      $label = "$($s.id)/$($p.id)"
      if (-not $p.id) { Add-Problem "$($s.places): a place has no id ($($p.name))"; continue }
      if ($ids.ContainsKey($p.id)) { Add-Problem "duplicate id $($p.id) in $($s.id) and $($ids[$p.id])" } else { $ids[$p.id] = $s.id }
      foreach ($f in 'name', 'category', 'reason', 'lat', 'lng') { if ($null -eq $p.$f -or "$($p.$f)" -eq '') { Add-Problem "${label}: missing $f" } }
      if ($p.category -and $CATEGORIES -notcontains $p.category) { Add-Problem "${label}: category '$($p.category)' is not one of $($CATEGORIES -join ', ')" }
      if ($p.halal -and $HALAL -notcontains $p.halal.status) { Add-Problem "${label}: halal status '$($p.halal.status)' is not one of $($HALAL -join ', ')" }
      if ($null -ne $p.lat -and $null -ne $p.lng) {
        $km = Get-Km $s.center[0] $s.center[1] $p.lat $p.lng
        if ($km -gt $s.radius_km) { Add-Problem ("{0}: {1:N1} km from the centre, outside the {2} km radius" -f $label, $km, $s.radius_km) }
      }
    }
  }
  foreach ($t in $itin.transfers) {
    $label = "transfer $($t.date) $($t.from)->$($t.to)"
    if ($t.date -lt $first -or $t.date -gt $last) { Add-Problem "${label}: date is outside the trip" }
    if ($t.time -and $t.time -notmatch $hhmm) { Add-Problem "${label}: time '$($t.time)' should look like 08:09" }
    if ($t.status -and $TRANSFER_STATUS -notcontains $t.status) { Add-Problem "${label}: status '$($t.status)' is not one of $($TRANSFER_STATUS -join ', ')" }
    $known = @($stopIds) + 'home'
    if ($known -notcontains $t.from) { Add-Problem "${label}: unknown 'from' stop" }
    if ($known -notcontains $t.to) { Add-Problem "${label}: unknown 'to' stop" }
    foreach ($leg in @($t.legs)) {
      foreach ($k in 'dep', 'arr') { if ($leg.$k -and $leg.$k -notmatch $hhmm) { Add-Problem "${label}: leg $k '$($leg.$k)' should look like 08:09" } }
    }
  }
  foreach ($d in $itin.days.PSObject.Properties.Name) { if ($d -lt $first -or $d -gt $last) { Add-Problem "days: $d is outside the trip" } }
  foreach ($b in $itin.bookings) { if ($b.status -and $TRANSFER_STATUS -notcontains $b.status) { Add-Problem "booking '$($b.what)': status '$($b.status)' is not one of $($TRANSFER_STATUS -join ', ')" } }
  "Checked $($itin.stops.Count) stops, $count places, $(@($itin.transfers).Count) transfers."
}

# help.json: emergency numbers, embassies, phrases. Every number needs what it's for, and a source.
$help = Read-Json 'data\help.json'
if ($help) {
  $langs = @($help.languages.PSObject.Properties | ForEach-Object { $_.Value.code })
  foreach ($c in $help.emergency.countries.PSObject.Properties) {
    if (-not $c.Value.source) { Add-Problem "help.json: emergency numbers for $($c.Name) have no source" }
    foreach ($n in $c.Value.numbers) { if (-not $n.number -or -not $n.what) { Add-Problem "help.json: a $($c.Name) emergency number is missing 'number' or 'what'" } }
  }
  foreach ($e in $help.emergency.embassies.PSObject.Properties) {
    if (-not $e.Value.source) { Add-Problem "help.json: embassy $($e.Name) has no source" }
    foreach ($n in $e.Value.phones) { if ($n.number -notmatch '^\+\d[\d ]+$') { Add-Problem "help.json: embassy $($e.Name) phone '$($n.number)' should start with + and the country code" } }
  }
  $nPhrases = 0
  foreach ($g in $help.phrases.PSObject.Properties) {
    foreach ($p in $g.Value) {
      $nPhrases++
      if (-not $p.en) { Add-Problem "help.json: a '$($g.Name)' phrase has no English 'en'" }
      $has = @($p.PSObject.Properties.Name | Where-Object { $langs -contains $_ })
      if (-not $has.Count) { Add-Problem "help.json: phrase '$($p.en)' has no it/de/fr text" }
    }
  }
  "Checked help.json: $(@($help.emergency.countries.PSObject.Properties).Count) countries, $(@($help.emergency.embassies.PSObject.Properties).Count) embassies, $nPhrases phrases."
}

if ($problems.Count) {
  "Found $($problems.Count) problem(s):"
  $problems | ForEach-Object { "  - $_" }
  exit 1
}
'All good.'
