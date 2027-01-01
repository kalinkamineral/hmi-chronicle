#requires -Version 7.4
param(
    [string] $SdkRoot = $env:ANDROID_HOME,
    [string] $JavaHome = $env:JAVA_HOME,
    [Parameter(Mandatory)] [string] $Output,
    [switch] $CreateKey
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$tools = (Resolve-Path -LiteralPath (Join-Path $SdkRoot 'build-tools/36.0.0')).Path
$lib = (Resolve-Path -LiteralPath (Join-Path $SdkRoot 'platforms/android-36/android.jar')).Path
$jdk = (Resolve-Path -LiteralPath (Join-Path $JavaHome 'bin')).Path
$apk = [IO.Path]::GetFullPath($Output, $PWD.Path)
if ([IO.Path]::GetExtension($apk) -ne '.apk') { throw '输出路径需要以 .apk 结尾。' }
$keys = Join-Path $env:LOCALAPPDATA 'hmi-chronicle/android-signing'
$store = Join-Path $keys 'chronicle.p12'
$secret = Join-Path $keys 'password.dpapi'
if ($CreateKey) {
    if ((Test-Path -LiteralPath $store) -or (Test-Path -LiteralPath $secret)) {
        throw '签名已存在。请去掉 -CreateKey 以复用原签名。'
    }
    [void][IO.Directory]::CreateDirectory($keys)
    $password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $password | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString |
        Set-Content -LiteralPath $secret -Encoding ascii
    try {
        $env:HMI_ANDROID_PASS = $password
        & "$jdk/keytool.exe" -genkeypair -storetype PKCS12 -keystore $store -alias chronicle `
            -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=HMI Chronicle Android' `
            -storepass:env HMI_ANDROID_PASS -noprompt
    } finally {
        $env:HMI_ANDROID_PASS = $null
        $password = $null
    }
}
if (!(Test-Path -LiteralPath $store) -or !(Test-Path -LiteralPath $secret)) {
    throw "未找到原签名 $keys 。仅首次制作独立安装包时使用 -CreateKey。"
}
& node "$repo/web/build.mjs" --check
$temp = [IO.Directory]::CreateTempSubdirectory('hmi-apk-')
Push-Location -LiteralPath $temp.FullName
try {
    & node "$PSScriptRoot/stage.mjs" "$($temp.FullName)/assets/hmi-chronicle"
    & "$tools/aapt2.exe" compile --dir "$PSScriptRoot/res" -o resources.zip
    & "$tools/aapt2.exe" link -I $lib --manifest "$PSScriptRoot/AndroidManifest.xml" -o unsigned.apk resources.zip
    $sources = (Get-ChildItem -LiteralPath "$PSScriptRoot/src" -Filter '*.java').FullName
    & "$jdk/javac.exe" '-J-Duser.language=en' -encoding UTF-8 -source 8 -target 8 `
        -bootclasspath "$lib;$tools/core-lambda-stubs.jar" -d classes $sources
    $classes = (Get-ChildItem -LiteralPath classes -Recurse -Filter '*.class').FullName
    & "$jdk/java.exe" -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $lib --output . $classes
    # Windows 版 aapt2 -A 会把嵌套资源写成反斜杠路径，Android AssetManager 无法读取。
    $files = @(Get-Item -LiteralPath 'classes.dex') + @(Get-ChildItem -LiteralPath 'assets' -File -Recurse)
    $zip = [IO.Compression.ZipFile]::Open("$($temp.FullName)/unsigned.apk", 'Update')
    try {
        foreach ($file in $files) {
            $name = [IO.Path]::GetRelativePath($temp.FullName, $file.FullName).Replace('\', '/')
            $level = if ($file.Extension -in '.webp', '.png', '.jpg') { 'NoCompression' } else { 'Optimal' }
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $name, $level)
        }
    } finally { $zip.Dispose() }
    & "$tools/zipalign.exe" -f 4 unsigned.apk aligned.apk
    $password = Get-Content -LiteralPath $secret -Encoding ascii | ConvertTo-SecureString
    try {
        $env:HMI_ANDROID_PASS = ConvertFrom-SecureString -SecureString $password -AsPlainText
        & "$jdk/java.exe" -jar "$tools/lib/apksigner.jar" sign --ks $store --ks-key-alias chronicle `
            --ks-pass env:HMI_ANDROID_PASS --v4-signing-enabled false --out game.apk aligned.apk
    } finally {
        $env:HMI_ANDROID_PASS = $null
    }
    & "$jdk/java.exe" -jar "$tools/lib/apksigner.jar" verify --verbose --print-certs game.apk
    & "$tools/zipalign.exe" -c 4 game.apk
    $entries = & "$tools/aapt.exe" list game.apk
    if (($entries -match '\\') -or 'assets/hmi-chronicle/index.html' -cnotin $entries -or
        ($entries -cmatch '^assets/').Count -ne $files.Count - 1) {
        throw 'APK 内部资源路径或数量不匹配。'
    }
    Copy-Item -LiteralPath 'game.apk' -Destination $apk
    Get-Item -LiteralPath $apk | Select-Object FullName, Length
} finally {
    Pop-Location
    if ($temp.Parent.FullName -eq [IO.Path]::TrimEndingDirectorySeparator([IO.Path]::GetTempPath()) -and
        $temp.Name.StartsWith('hmi-apk-')) {
        Remove-Item -LiteralPath $temp.FullName -Recurse -Force
    }
}
