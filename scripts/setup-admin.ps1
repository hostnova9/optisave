$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Set-Location $project
Write-Host "HostNova - secure local Administrator setup" -ForegroundColor Cyan
Write-Host "Requires your current Neon connection in .env. This does NOT open an admin registration webpage."
$email = Read-Host 'Enter your HostNova account email (existing or new)'
$name = Read-Host 'Full name (only used if account is new)'
$secure = Read-Host 'Existing account password, or a new strong password (input hidden)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $env:HOSTNOVA_ADMIN_SETUP_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    & node (Join-Path $PSScriptRoot 'setup-admin.js') $email $name
} finally {
    Remove-Item Env:HOSTNOVA_ADMIN_SETUP_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
}
