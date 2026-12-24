# Run locally in PowerShell. The private signing key stays outside the repository.
$ErrorActionPreference = "Stop"
$keytool = Get-Command keytool -ErrorAction SilentlyContinue
if (-not $keytool) { throw "Can cai JDK 17 (keytool) hoac them thu muc JDK bin vao PATH." }
$key = Join-Path $env:USERPROFILE "ssk-release.p12"
if (-not (Test-Path $key)) {
    Write-Host "Tao khoa ky co dinh. Nhap mat khau manh va luu rieng."
    & keytool -genkeypair -storetype PKCS12 -keystore $key -alias ssk-release -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=So Su Kien"
    if ($LASTEXITCODE -ne 0) { throw "Khong tao duoc khoa ky." }
} else {
    Write-Host "Da co khoa ky. Khong tao lai de giu kha nang cap nhat."
}
& keytool -list -keystore $key -storetype PKCS12 -alias ssk-release
if ($LASTEXITCODE -ne 0) { throw "Khong doc duoc khoa ky. Kiem tra mat khau va alias." }
[Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | Set-Clipboard
Write-Host "Da sao chep Base64 vao clipboard (khong in ra man hinh)."
Write-Host "GitHub repo > Settings > Secrets and variables > Actions > New repository secret"
Write-Host "SSK_KEYSTORE_B64: dan clipboard."
Write-Host "SSK_KEYSTORE_PASSWORD: nhap mat khau khoa ky."
Write-Host "Sao luu an toan file: $key ; KHONG dua len Git hoac chia se. Xoa clipboard sau khi dan."
