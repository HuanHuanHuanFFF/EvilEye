$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$destination = '.cache/log-tests'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
Copy-Item -Path 'dist/*.dll' -Destination $destination -Force
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$metadata = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\*\Windows.winmd" | Sort-Object Length | Select-Object -Last 1
$refs = @("/r:$($metadata.FullName)","/r:$framework\System.Runtime.WindowsRuntime.dll","/r:$framework\System.Runtime.dll","/r:$framework\System.Threading.Tasks.dll",'/r:dist\Microsoft.Web.WebView2.Core.dll','/r:dist\Microsoft.Web.WebView2.WinForms.dll')
& "$framework\csc.exe" /nologo /utf8output /target:exe /codepage:65001 /platform:x64 /r:System.Web.Extensions.dll /main:ReadGameLog /out:.cache\log-tests\ReadLog.exe @refs desktop\EvilLedger.cs desktop\Overlay.cs desktop\GameLog.cs desktop\LogSettings.cs tests\ReadGameLog.cs
if($LASTEXITCODE){throw 'Desktop test build failed.'}
