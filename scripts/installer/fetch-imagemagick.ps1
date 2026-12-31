# Fetch the pinned official immutable Windows portable release at build time.
param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$version = '7.1.2-39'
$name = "ImageMagick-$version-portable-Q8-x64.7z"
$repo = 'https://api.github.com/repos/ImageMagick/ImageMagick'
$headers = @{ 'User-Agent' = 'BloggerPublisherPro-build'; 'Accept' = 'application/vnd.github+json' }
$release = Invoke-RestMethod "$repo/releases/tags/$version" -Headers $headers
if ($release.tag_name -ne $version -or $release.immutable -ne $true) { throw 'Expected immutable ImageMagick release' }
$assets = @($release.assets | Where-Object { $_.name -ceq $name })
if ($assets.Count -ne 1 -or $assets[0].digest -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Official asset SHA256 missing' }
$asset = $assets[0]
$url = "https://github.com/ImageMagick/ImageMagick/releases/download/$version/$name"
if ($asset.browser_download_url -cne $url) { throw 'Unexpected download URL' }
if (Test-Path -LiteralPath $Destination) { throw 'Destination already exists' }
$temp = Join-Path ([IO.Path]::GetTempPath()) ("bp-magick-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temp | Out-Null
try {
  $archive = Join-Path $temp $name
  Invoke-WebRequest -Uri $url -OutFile $archive
  $hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
  if ("sha256:$hash" -cne $asset.digest) { throw 'ImageMagick archive hash mismatch' }
  $extract = Join-Path $temp 'extracted'
  $seven = Get-Command 7z.exe -ErrorAction SilentlyContinue
  if (-not $seven) { $seven = Get-Command "$env:ProgramFiles\7-Zip\7z.exe" }
  & $seven.Source x $archive "-o$extract" -y
  if ($LASTEXITCODE -ne 0) { throw 'ImageMagick extraction failed' }
  $engines = @(Get-ChildItem -LiteralPath $extract -Filter magick.exe -Recurse -File)
  if ($engines.Count -ne 1) { throw 'Expected one portable magick.exe' }
  $base = $engines[0].Directory.FullName
  if (-not @(Get-ChildItem -LiteralPath $base -Filter 'LICENSE*' -Recurse -File).Count) { throw 'ImageMagick license missing' }
  $v = & $engines[0].FullName -version
  if ($LASTEXITCODE -ne 0 -or ($v -join ' ') -notmatch 'Version: ImageMagick 7\.1\.2-39(?:\s|$)') { throw 'Unexpected ImageMagick version' }
  Copy-Item -LiteralPath $base -Destination $Destination -Recurse
  @{version=$version; asset=$name; sha256=$hash; url=$url} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Destination 'bp-bundle.json') -Encoding ascii
} finally { Remove-Item -LiteralPath $temp -Recurse -Force }
