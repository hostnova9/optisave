$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Node.js is required to configure your login.'; exit 1 }
Write-Host ''
Write-Host 'HOSTNOVA - ONE LOGIN FOR CUSTOMERS AND OWNER'
Write-Host 'The owner signs in through the same HostNova sign-in page.'
$email = (Read-Host 'Owner admin email').Trim()
$name = (Read-Host 'Display name (e.g. HostNova Owner)').Trim()
$secure1 = Read-Host 'Choose owner password (14+ characters, hidden)' -AsSecureString
$secure2 = Read-Host 'Confirm owner password (hidden)' -AsSecureString
$p1 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure1)
$p2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure2)
try {
  $password1 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p1)
  $password2 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p2)
  if ($password1 -cne $password2) { Write-Host 'Passwords do not match.'; exit 1 }
  if ($password1.Length -lt 14) { Write-Host 'Password must be 14 characters or longer.'; exit 1 }
  $data = @{email = $email; name = $name; password = $password1} | ConvertTo-Json -Compress
  $data | node scripts/setup-owner-login.js
  if ($LASTEXITCODE -ne 0) { exit 1 }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p1)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p2)
  Remove-Variable password1, password2, data -ErrorAction SilentlyContinue
}
