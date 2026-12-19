param([switch]$Web)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
if ($Web) {
 npm.cmd run build
 if($LASTEXITCODE){throw 'vite'}
}
if(!(Test-Path -LiteralPath ./dist/index.html)){throw 'Build the web bundle first'}
if (!$env:JAVA_HOME) { throw 'Set JAVA_HOME to JDK 21' }
if (!$env:ANDROID_HOME -and (!$env:MATTER_TOOLS -or !$env:MATTER_PLATFORM)) { throw 'Set ANDROID_HOME to your Android SDK' }
$tools=if ($env:MATTER_TOOLS) { $env:MATTER_TOOLS } else { Join-Path $env:ANDROID_HOME 'build-tools/35.0.0' }
$platform=if ($env:MATTER_PLATFORM) { $env:MATTER_PLATFORM } else { Join-Path $env:ANDROID_HOME 'platforms/android-35/android.jar' }
$env:Path="$env:JAVA_HOME\bin;$tools;"+$env:Path
$private=Join-Path $env:LOCALAPPDATA 'Matter-Live-Dev'
$target=Join-Path $private ("apk-build-"+[guid]::NewGuid().ToString("N"))
$out=Join-Path $PSScriptRoot "release\Matter-Live.apk"
$null=New-Item -ItemType Directory -Path "$target/res/drawable","$target/java","$target/dex","$PSScriptRoot/release" -Force
Copy-Item -LiteralPath public/icons/icon-512.png -Destination "$target/res/drawable/app_icon.png"
Copy-Item -LiteralPath native/res/drawable-v26 -Destination "$target/res" -Recurse
function Invoke-AndroidTool {
 $toolName=$args[0]
 $paramsList=$args[1..($args.Length-1)]
 & $toolName @paramsList
 if($LASTEXITCODE){throw "$toolName failed ($LASTEXITCODE)"}
}
Invoke-AndroidTool aapt2.exe compile --dir "$target/res" -o "$target/res.zip"
Invoke-AndroidTool aapt2.exe link -I $platform --manifest native/AndroidManifest.xml -o "$target/raw.apk" "$target/res.zip"
Copy-Item -LiteralPath ./dist -Destination "$target/assets" -Recurse
Invoke-AndroidTool javac.exe -J-Xmx256m -encoding UTF-8 -source 8 -target 8 -classpath $platform -d "$target/java" native/Main.java native/Live.java native/FinaleIntent.java native/FinaleVoice.java
Invoke-AndroidTool jar.exe cf "$target/classes.jar" -C "$target/java" .
Invoke-AndroidTool java.exe -Xmx384m -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $platform --output "$target/dex" "$target/classes.jar"
Invoke-AndroidTool jar.exe uf "$target/raw.apk" -C "$target/dex" classes.dex -C $target assets
$files = & jar.exe tf "$target/raw.apk"
if($files -notcontains "assets/covers/live-racer.png" -or !($files -match '^assets/assets/index-[^/]+[.]js$') -or $files -notcontains "assets/covers/live-handle.png" -or $files -notcontains "assets/covers/live-plane.png"){throw 'Invalid WebView asset paths'}
Invoke-AndroidTool zipalign.exe -f 4 "$target/raw.apk" "$target/aligned.apk"
$keystore=Join-Path $private 'live-dev.jks'
$pass=Join-Path $private 'live-local.xml'
if(!(Test-Path -LiteralPath $keystore)){
 $env:BAY_LIVE_PASS=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
 ConvertTo-SecureString $env:BAY_LIVE_PASS -AsPlainText -Force | Export-Clixml -LiteralPath $pass
 Invoke-AndroidTool keytool.exe -genkeypair -keystore $keystore -alias matter-live '-storepass:env' BAY_LIVE_PASS '-keypass:env' BAY_LIVE_PASS -keyalg RSA -keysize 2048 -validity 7300 -dname "CN=Matter Local Build"
} else {
 $env:BAY_LIVE_PASS=ConvertFrom-SecureString (Import-Clixml -LiteralPath $pass) -AsPlainText
}
try {
 Invoke-AndroidTool java.exe -Xmx256m -jar "$tools/lib/apksigner.jar" sign --ks $keystore --ks-pass env:BAY_LIVE_PASS --ks-key-alias matter-live --out $out "$target/aligned.apk"
} finally { $env:BAY_LIVE_PASS=$null }
Invoke-AndroidTool java.exe -Xmx256m -jar "$tools/lib/apksigner.jar" verify --verbose $out
Get-Item $out | Select-Object Length,FullName
