# Explicit recovery only. No periodic check and no application or user data transfers.
$ErrorActionPreference = 'Stop'
$assets = Join-Path $PSScriptRoot '../assets'
New-Item -ItemType Directory -Path $assets -Force | Out-Null
$manifest = Get-Content -Raw -Encoding UTF8 "$PSScriptRoot/assets.json" | ConvertFrom-Json
foreach ($file in $manifest.PSObject.Properties) {
    $dest = Join-Path $assets $file.Name
    if ((Test-Path -LiteralPath $dest) -and (Get-FileHash -LiteralPath $dest).Hash -eq $file.Value) { continue }
    $url = "https://neoroid-creator.pages.dev/assets/" + $file.Name
    if ($file.Name -eq 'model.json') { $url += '?v=' + $file.Value }
    $temp = Join-Path $assets ([guid]::NewGuid().ToString() + '.tmp')
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $temp -TimeoutSec 45
        if ((Get-FileHash -LiteralPath $temp).Hash -ne $file.Value) { throw "Asset version changed: $url" }
        Move-Item -LiteralPath $temp -Destination $dest -Force
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
}
