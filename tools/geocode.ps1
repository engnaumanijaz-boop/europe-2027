# Geocode a list of places with OpenStreetMap Nominatim (1 request/second, per its usage policy).
# Input: JSON file with [{ "id": "...", "q": "Place name, street, city" }]
# Usage: powershell -ExecutionPolicy Bypass -File tools\geocode.ps1 -In queries.json -Out results.json
param([Parameter(Mandatory)][string]$In, [Parameter(Mandatory)][string]$Out)
[Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$items = Get-Content $In -Raw -Encoding UTF8 | ConvertFrom-Json
$results = @()
foreach ($it in $items) {
  $url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=0&q=' + [Uri]::EscapeDataString($it.q)
  try {
    $r = Invoke-RestMethod -Uri $url -Headers @{ 'User-Agent' = 'travel-companion-pwa-geocoder/1.0'; 'Accept-Language' = 'en' } -TimeoutSec 30
    if ($r -and $r.Count -gt 0) {
      $f = $r[0]
      $results += [pscustomobject]@{ id = $it.id; q = $it.q; lat = [math]::Round([double]$f.lat, 6); lng = [math]::Round([double]$f.lon, 6); name = $f.display_name; osm = "https://www.openstreetmap.org/$($f.osm_type)/$($f.osm_id)" }
    } else {
      $results += [pscustomobject]@{ id = $it.id; q = $it.q; lat = $null; lng = $null; name = 'NOT FOUND'; osm = $null }
    }
  } catch {
    $results += [pscustomobject]@{ id = $it.id; q = $it.q; lat = $null; lng = $null; name = "ERROR: $($_.Exception.Message)"; osm = $null }
  }
  Start-Sleep -Milliseconds 1100
}
$results | ConvertTo-Json -Depth 4 | Out-File $Out -Encoding utf8
$results | ForEach-Object { '{0,-28} {1,10} {2,10}  {3}' -f $_.id, $_.lat, $_.lng, ($_.name -replace '^(.{0,90}).*', '$1') }
