# Prints a fingerprint of the dashboard source. start.bat compares it with the last build and rebuilds only when it changed.
$root = Split-Path -Parent $PSScriptRoot
$files = @(Get-ChildItem (Join-Path $root 'web\src') -Recurse -File) + @(Get-Item (Join-Path $root 'web\package.json'), (Join-Path $root 'web\next.config.mjs'))
$sb = New-Object System.Text.StringBuilder
foreach ($f in ($files | Sort-Object FullName)) { [void]$sb.Append((Get-FileHash $f.FullName -Algorithm MD5).Hash) }
$md5 = [System.Security.Cryptography.MD5]::Create()
($md5.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($sb.ToString())) | ForEach-Object { $_.ToString('x2') }) -join ''
