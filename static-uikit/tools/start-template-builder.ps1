param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = Join-Path $root 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) {
  $node = (Get-Command node.exe -ErrorAction Stop).Source
}
$script = Join-Path $PSScriptRoot 'document-manager-server.cjs'
if ($NoBrowser) {
  & $node $script
  exit $LASTEXITCODE
}
Start-Process -FilePath $node -ArgumentList ('"{0}" --open' -f $script) -WindowStyle Hidden
