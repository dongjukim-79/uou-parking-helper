# Downloads the official Node.js LTS zip into <Dir>\.node (no admin, nothing installed system-wide). ASCII only.
param([string]$Dir)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = (Resolve-Path -LiteralPath $Dir).Path.TrimEnd('\')
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$base = 'https://nodejs.org/dist/latest-v24.x'
$tmp = Join-Path $env:TEMP ('uou-node-' + [guid]::NewGuid()); New-Item -ItemType Directory $tmp | Out-Null
try {
  $sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
  if ($sums -is [byte[]]) { $sums = [Text.Encoding]::ASCII.GetString($sums) }
  $m = [regex]::Match($sums, "(?m)^([0-9a-f]{64})\s+(node-v[\d.]+-win-$arch\.zip)")
  if (-not $m.Success) { throw 'Node.js file not found' }
  $zip = Join-Path $tmp 'node.zip'
  Invoke-WebRequest "$base/$($m.Groups[2].Value)" -OutFile $zip -UseBasicParsing
  # Not Get-FileHash: it is missing when Windows PowerShell is started from PowerShell 7
  $fs = [IO.File]::OpenRead($zip)
  try { $hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($fs)).Replace('-', '') } finally { $fs.Dispose() }
  if ($hash -ne $m.Groups[1].Value) { throw 'Node.js checksum mismatch' }
  & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $tmp
  if ($LASTEXITCODE) { throw 'unzip failed' }
  $new = Join-Path $dir '.node'
  if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force }
  Move-Item -LiteralPath (Get-ChildItem $tmp -Directory)[0].FullName -Destination $new
} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
