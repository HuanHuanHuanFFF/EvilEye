$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$cache = Join-Path (Get-Location) '.cache'
$lib = Join-Path $cache 'webview'
$archive = Join-Path $cache 'webview.zip'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$metadata = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\*\Windows.winmd" | Sort-Object Length | Select-Object -Last 1
if(!$metadata){throw 'Please install the Windows 10 or 11 SDK.'}
if(!(Test-Path -LiteralPath $archive)){
    New-Item -ItemType Directory -Path $cache -Force | Out-Null
    Invoke-WebRequest -UseBasicParsing 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3650.58/microsoft.web.webview2.1.0.3650.58.nupkg' -OutFile $archive
}
if((Get-FileHash -LiteralPath $archive).Hash -ne '911A472128C82AC8BAA0C486C23342CC9DD6E7DC50D754E676726642CA065C60'){throw 'Invalid WebView2 package'}
if(!(Test-Path -LiteralPath "$lib\lib\net462")){Expand-Archive -LiteralPath $archive -DestinationPath $lib -Force}
foreach($name in @('Core','WinForms')){
    Copy-Item -LiteralPath "$lib\lib\net462\Microsoft.Web.WebView2.$name.dll" -Destination dist
}
Copy-Item -LiteralPath "$lib\runtimes\win-x64\native\WebView2Loader.dll" -Destination dist
Copy-Item -LiteralPath "$lib\LICENSE.txt" -Destination 'dist\WebView2-License.txt'
Copy-Item -LiteralPath "$lib\NOTICE.txt" -Destination 'dist\WebView2-Notice.txt'
$refs = @("/r:$($metadata.FullName)","/r:$framework\System.Runtime.WindowsRuntime.dll","/r:$framework\System.Runtime.dll","/r:$framework\System.Threading.Tasks.dll",'/r:dist\Microsoft.Web.WebView2.Core.dll','/r:dist\Microsoft.Web.WebView2.WinForms.dll')
& "$framework\csc.exe" /nologo /utf8output /target:winexe /codepage:65001 /platform:x64 /r:System.Web.Extensions.dll /optimize+ /win32icon:desktop\EvilLedger.ico /out:dist\EvilLedger.exe @refs desktop\EvilLedger.cs desktop\Overlay.cs desktop\GameLog.cs desktop\LogSettings.cs
if($LASTEXITCODE){throw 'Desktop build failed.'}
Write-Output 'Built dist\EvilLedger.exe'
