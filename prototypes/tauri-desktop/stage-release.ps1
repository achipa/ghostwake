param(
    [string]$Target,
    [string]$Toolchain
)

$ErrorActionPreference = 'Stop'
$prototype = $PSScriptRoot
$repo = Split-Path (Split-Path $prototype -Parent) -Parent

Push-Location $repo
try {
    npm run build
} finally {
    Pop-Location
}
Push-Location $prototype
try {
    $targetArgs = @('build', '--release')
    $cargoArgs = @()
    if ($Toolchain) {
        $cargoArgs += "+$Toolchain"
    }
    if ($Target) {
        $targetArgs += @('--target', $Target)
    }
    cargo @cargoArgs @targetArgs
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }

    $targetDirectory = if ($Target) {
        Join-Path 'target' $Target
    } else {
        'target'
    }
    $releaseDirectory = Join-Path $targetDirectory 'release'
    $metadata = cargo @cargoArgs metadata --format-version 1 | ConvertFrom-Json
    $steamworksSys = $metadata.packages |
        Where-Object name -EQ 'steamworks-sys' |
        Select-Object -First 1
    if (!$steamworksSys) {
        throw 'steamworks-sys package metadata was not found.'
    }
    $steamDll = Join-Path (Split-Path $steamworksSys.manifest_path -Parent) `
        'lib\steam\redistributable_bin\win64\steam_api64.dll'

    $stage = Join-Path $prototype 'dist-release'
    Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory $stage | Out-Null
    Copy-Item (Join-Path $releaseDirectory 'ghostwake-tauri-prototype.exe') $stage
    Copy-Item (Join-Path $releaseDirectory 'WebView2Loader.dll') $stage
    Copy-Item $steamDll $stage
} finally {
    Pop-Location
}
