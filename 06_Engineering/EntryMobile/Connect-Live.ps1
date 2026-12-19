param([Parameter(Mandatory)][string]$Serial, [string]$CameraSerial=$env:DROIDCAM_SERIAL, [switch]$Install, [switch]$Open)
$ErrorActionPreference='Stop'
$adb=(Get-Command adb.exe -ErrorAction Stop).Source
if(!$Serial -or $Serial -eq $CameraSerial){throw 'Specify a separate display phone'}
if((& $adb -s $Serial get-state) -ne "device"){throw "USB debugging is not connected or authorized."}
$model=(& $adb -s $Serial shell getprop ro.product.model).Trim()
$site=Invoke-RestMethod -Uri http://127.0.0.1:18081/api/model -NoProxy -TimeoutSec 3
if($site.modelId -notin @("19507D","plane")){throw 'Start the updated Matter server on 8000 first.'}
if(!((& $adb -s $Serial reverse --list) -match 'tcp:18081 tcp:18081\s*$')){
 & $adb -s $Serial reverse --no-rebind tcp:18081 tcp:18081
 if($LASTEXITCODE){throw 'Phone port 18081 is occupied'}
}
if($Install){
 $apk=Join-Path $PSScriptRoot "release/Matter-Live.apk"
 if(!(Test-Path -LiteralPath $apk)){throw 'Missing APK'}
 $result=& $adb -s $Serial install --no-incremental -r $apk
 Write-Output $result
 if($LASTEXITCODE -or $result -notcontains 'Success'){throw 'Install did not complete'}
}
if($Open){
 & $adb -s $Serial shell am start -W -n com.bayhack.matter.live/.Main
 if($LASTEXITCODE){throw 'App did not launch'}
}
Write-Output ("{0} connected to {1} step {2}" -f $model,$site.modelId,$site.step)
