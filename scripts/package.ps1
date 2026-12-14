$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$files=@('EvilLedger.exe','index.html','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','licenses.txt','WebView2-License.txt','WebView2-Notice.txt')
$paths=$files | ForEach-Object { (Resolve-Path -LiteralPath (Join-Path 'dist' $_)).Path }
$paths+=(Resolve-Path -LiteralPath 'README.md').Path
$paths+=(Resolve-Path -LiteralPath 'LICENSE').Path
$docs=@('docs/icon.png','docs/overlay.png','docs/dashboard.png','docs/guide.md')
$bundle='EvilLedger-Windows-x64.zip'
Compress-Archive -LiteralPath $paths -DestinationPath $bundle -Force
$archive=[IO.Compression.ZipFile]::Open((Resolve-Path -LiteralPath $bundle),[IO.Compression.ZipArchiveMode]::Update)
try {
    foreach($doc in $docs){
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Resolve-Path -LiteralPath $doc).Path,$doc) | Out-Null
    }
} finally {$archive.Dispose()}
$archive=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $bundle))
try {
    foreach($path in ($paths+$docs)){
        $name=if ($path -in $docs){$path}else{Split-Path -Path $path -Leaf}
        $entry=$archive.GetEntry($name)
        if(!$entry){throw "Missing file $name"}
        $stream=$entry.Open()
        try{
            if((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath $path).Hash){throw "Bad hash $name"}
        } finally {$stream.Dispose()}
    }
    $archive.Entries | Select-Object Name,Length
} finally {$archive.Dispose()}
Get-Item -LiteralPath $bundle | Select-Object Name,Length
