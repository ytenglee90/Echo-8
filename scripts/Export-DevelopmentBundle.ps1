[CmdletBinding()]
param([string]$OutputPath)

$ErrorActionPreference = 'Stop'
$AppRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$CanvasRoot = (Resolve-Path -LiteralPath (Join-Path $AppRoot '..')).Path
$WorkspaceRoot = (Resolve-Path -LiteralPath (Join-Path $CanvasRoot '..')).Path
$PackageRoot = Join-Path $CanvasRoot 'packages'
if (-not $OutputPath) {
    $OutputPath = Join-Path $PackageRoot ('Echo-8-Codex-Development-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.zip')
}
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
$packagePrefix = [IO.Path]::GetFullPath($PackageRoot) + [IO.Path]::DirectorySeparatorChar
if (-not $OutputPath.StartsWith($packagePrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Development bundles must be written inside Canvas-App/packages/.'
}
if (Test-Path -LiteralPath $OutputPath) { throw "Refusing to overwrite $OutputPath" }
if (Test-Path -LiteralPath (Join-Path $AppRoot '.git/index.lock')) { throw 'Git index is busy.' }
$gitConfig = Join-Path $AppRoot '.git/config'
if (Test-Path -LiteralPath $gitConfig) {
    $configText = Get-Content -LiteralPath $gitConfig -Raw
    if ($configText -match 'https?://[^\s/]+@|extraheader|password\s*=|token\s*=|credential\s*=') {
        throw 'Git config contains credentials or a credential override; remove it before exporting.'
    }
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$excludedDirectories = @('node_modules', 'local-data', '.next', '.vinext', '.wrangler', 'dist',
    'out', 'build', 'test-results', 'playwright-report', '.portable-stage', '.pnpm-store')
$portableFiles = @('Echo-8.html', 'Echo-8-text-assist-rules.txt', 'SHA256SUMS.txt')
$files = [Collections.Generic.List[IO.FileInfo]]::new()
foreach ($relative in @('AGENTS.md', 'README.md', 'Canvas-App/AGENTS.md', 'Canvas-App/README.md')) {
    $files.Add((Get-Item -LiteralPath (Join-Path $WorkspaceRoot $relative)))
}
function Add-ProjectFiles([string]$Directory) {
    foreach ($item in Get-ChildItem -LiteralPath $Directory -Force) {
        $relative = [IO.Path]::GetRelativePath($AppRoot, $item.FullName).Replace('\', '/')
        $isGit = $relative -eq '.git' -or $relative.StartsWith('.git/')
        if (-not $isGit) {
            if ($item.PSIsContainer -and $excludedDirectories -contains $item.Name) { continue }
            if ($relative.StartsWith('artifacts/') -and $portableFiles -notcontains $relative.Substring(10)) { continue }
            if (-not $item.PSIsContainer -and ($item.Name -match '\.log$|\.tsbuildinfo$|\.pid$' -or
                ($item.Name -like '.env*' -and $item.Name -ne '.env.example') -or
                ($item.Name -like '.dev.vars*' -and $item.Name -ne '.dev.vars.example'))) { continue }
        }
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Cannot export a source link without checking its target: $relative"
        }
        if ($item.PSIsContainer) { Add-ProjectFiles $item.FullName } else { $files.Add($item) }
    }
}
Add-ProjectFiles $AppRoot
foreach ($required in $portableFiles) {
    if (-not (Test-Path -LiteralPath (Join-Path $AppRoot "artifacts/$required"))) {
        throw "Missing portable output: $required. Run pnpm run build:portable first."
    }
}
New-Item -ItemType Directory -Path $PackageRoot -Force | Out-Null
$partialPath = $OutputPath + '.partial'
$manifest = [Collections.Generic.List[object]]::new()
$zip = [IO.Compression.ZipFile]::Open($partialPath, [IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($file in ($files | Sort-Object FullName)) {
        $name = 'Echo-8/' + [IO.Path]::GetRelativePath($WorkspaceRoot, $file.FullName).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $name,
            [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        $manifest.Add([ordered]@{ path = $name; bytes = $file.Length;
            sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant() })
    }
    $entry = $zip.CreateEntry('Echo-8/DEVELOPMENT-MANIFEST.json')
    $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
    try { $writer.Write((ConvertTo-Json -InputObject @($manifest.ToArray()) -Depth 4)) }
    finally { $writer.Dispose() }
} finally { $zip.Dispose() }

$zip = [IO.Compression.ZipFile]::OpenRead($partialPath)
try {
    if ($zip.Entries.Count -ne $manifest.Count + 1) { throw 'ZIP entry count mismatch.' }
    foreach ($record in $manifest) {
        $entry = $zip.GetEntry($record.path)
        if (-not $entry -or $entry.Length -ne $record.bytes) { throw "Missing or truncated entry: $($record.path)" }
        $stream = $entry.Open()
        $hash = [Security.Cryptography.SHA256]::Create()
        try { $actual = [Convert]::ToHexString($hash.ComputeHash($stream)).ToLowerInvariant() }
        finally { $hash.Dispose(); $stream.Dispose() }
        if ($actual -ne $record.sha256) { throw "ZIP checksum mismatch: $($record.path)" }
    }
} finally { $zip.Dispose() }
Move-Item -LiteralPath $partialPath -Destination $OutputPath
$zipHash = (Get-FileHash -LiteralPath $OutputPath -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText($OutputPath + '.sha256', "$zipHash  $([IO.Path]::GetFileName($OutputPath))`n", [Text.UTF8Encoding]::new($false))
[pscustomobject]@{ Path = $OutputPath; Files = $manifest.Count;
    MiB = [Math]::Round((Get-Item -LiteralPath $OutputPath).Length / 1MB, 2); SHA256 = $zipHash }
