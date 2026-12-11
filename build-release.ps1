$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
Set-Location $root
$gradlePath = Join-Path $root "android\app\build.gradle"
$content = Get-Content -Raw $gradlePath
if ($content -match 'versionCode\s+(\d+)') { $current = [int]$matches[1] } else { Write-Error "versionCode non trovato"; exit 1 }
$new = $current + 1
Write-Host "versionCode: $current -> $new"
$updated = $content -replace "versionCode\s+$current", "versionCode $new"
[System.IO.File]::WriteAllText($gradlePath, $updated, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "`n--- npm run build ---"
npm run build
Write-Host "`n--- npx cap sync android ---"
npx cap sync android
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
Write-Host "`n--- gradlew.bat clean bundleRelease ---"
Push-Location (Join-Path $root "android")
try { .\gradlew.bat clean bundleRelease } finally { Pop-Location }
$aabPath = Join-Path $root "android\app\build\outputs\bundle\release\app-release.aab"
if (Test-Path $aabPath) {
    $info = Get-Item $aabPath
    Write-Host "`n=== BUILD COMPLETATA ==="
    Write-Host "versionCode: $new"
    Write-Host "AAB: $($info.FullName)"
}
