$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$framework = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319"
$compiler = Join-Path $framework "csc.exe"
if (-not (Test-Path -LiteralPath $compiler)) {
    throw "The Windows .NET Framework compiler was not found."
}
$output = Join-Path $repo "prototype\public\downloads\LowSpecHardware.exe"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $output) | Out-Null
$compilerOptions = @("/nologo", "/warnaserror+", "/optimize+", "/target:winexe", "/platform:anycpu",
    "/reference:System.Management.dll", "/reference:System.Windows.Forms.dll", "/out:$output")
& $compiler @compilerOptions (Join-Path $PSScriptRoot "HardwareHelper.cs")
if ($LASTEXITCODE -ne 0) { throw "Windows helper compilation failed." }
Get-FileHash -LiteralPath $output -Algorithm SHA256
