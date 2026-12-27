param(
  [string]$OutputPath
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$extensionRoot = Join-Path $projectRoot 'extensions/vscode'
$manifest = Get-Content -LiteralPath (Join-Path $extensionRoot 'package.json') -Raw | ConvertFrom-Json
if (-not $OutputPath) { $OutputPath = Join-Path $extensionRoot "$($manifest.name)-$($manifest.version).vsix" }
$OutputPath = [System.IO.Path]::GetFullPath($OutputPath)
$projectPrefix = [System.IO.Path]::GetFullPath($projectRoot).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
if (-not $OutputPath.StartsWith($projectPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw 'The VSIX output must be inside the proseguard project.'
}

node (Join-Path $PSScriptRoot 'build-vscode.js')
if ($LASTEXITCODE -ne 0) { throw 'The VS Code extension build failed.' }

$escape = { param($value) [System.Security.SecurityElement]::Escape([string]$value) }
$id = & $escape $manifest.name
$publisher = & $escape $manifest.publisher
$version = & $escape $manifest.version
$name = & $escape $manifest.displayName
$description = & $escape $manifest.description
$engine = & $escape $manifest.engines.vscode
$vsixManifest = @"
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="$id" Version="$version" Publisher="$publisher" />
    <DisplayName>$name</DisplayName>
    <Description xml:space="preserve">$description</Description>
    <Tags>linter,writing</Tags>
    <GalleryFlags>Private</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="$engine" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Code.ExecutesCode" Value="true" />
    </Properties>
    <License>extension/LICENSE.txt</License>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code" /></Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
  </Assets>
</PackageManifest>
"@
$contentTypes = @'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".cjs" ContentType="application/javascript" />
  <Default Extension=".md" ContentType="text/markdown" />
  <Default Extension=".txt" ContentType="text/plain" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>
'@

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [System.IO.File]::Open($OutputPath, [System.IO.FileMode]::CreateNew)
try {
  $archive = [System.IO.Compression.ZipArchive]::new($stream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
  try {
    function Add-TextEntry([string]$EntryName, [string]$Text) {
      $entry = $archive.CreateEntry($EntryName)
      $writer = [System.IO.StreamWriter]::new($entry.Open(), [System.Text.UTF8Encoding]::new($false))
      try { $writer.Write($Text) } finally { $writer.Dispose() }
    }
    Add-TextEntry '[Content_Types].xml' $contentTypes
    Add-TextEntry 'extension.vsixmanifest' $vsixManifest
    $files = @('package.json', 'extension.cjs', 'README.md', 'lib/controller.cjs')
    foreach ($relative in $files) {
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $extensionRoot $relative), "extension/$relative")
    }
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $extensionRoot 'LICENSE'), 'extension/LICENSE.txt')
    $distRoot = Join-Path $extensionRoot 'dist'
    foreach ($file in Get-ChildItem -LiteralPath $distRoot -File -Recurse) {
      $relative = [System.IO.Path]::GetRelativePath($extensionRoot, $file.FullName).Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, "extension/$relative")
    }
  } finally { $archive.Dispose() }
} finally { $stream.Dispose() }
Write-Output "Created $OutputPath"
