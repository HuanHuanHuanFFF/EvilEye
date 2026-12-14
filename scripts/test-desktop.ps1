$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$destination = '.cache/check-app'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
Copy-Item -Path 'dist/*.dll','dist/index.html' -Destination $destination -Force
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$metadata = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\*\Windows.winmd" | Sort-Object Length | Select-Object -Last 1
$refs = @("/r:$($metadata.FullName)","/r:$framework\System.Runtime.WindowsRuntime.dll","/r:$framework\System.Runtime.dll","/r:$framework\System.Threading.Tasks.dll",'/r:dist\Microsoft.Web.WebView2.Core.dll','/r:dist\Microsoft.Web.WebView2.WinForms.dll')
& "$framework\csc.exe" /nologo /utf8output /target:winexe /codepage:65001 /platform:x64 /r:System.Web.Extensions.dll /main:DesktopSmoke /out:.cache\check-app\Probe.exe @refs desktop\EvilLedger.cs desktop\Overlay.cs desktop\GameLog.cs desktop\LogSettings.cs tests\DesktopSmoke.cs
if($LASTEXITCODE){throw 'Desktop test build failed.'}
$proc = Start-Process -FilePath '.cache/check-app/Probe.exe' -WindowStyle Hidden -PassThru
if(!$proc.WaitForExit(36000)){
    $proc.Kill()
    throw 'Desktop smoke test timed out'
}
Get-Content -LiteralPath '.cache/desktop-check.txt'
if($proc.ExitCode){throw 'Desktop integration test failed.'}
