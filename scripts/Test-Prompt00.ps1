# Documentation acceptance checks only. No application or database mutations.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$strictUtf8 = New-Object System.Text.UTF8Encoding($false, $true)
$checks = New-Object 'System.Collections.Generic.List[object]'
$documents = @{}
$requiredDocs = @('MASTER_SPEC.md', 'ARCHITECTURE.md', 'DATABASE_DESIGN.md', 'API_SPEC.md', 'ROADMAP.md', 'PROGRESS.md', 'TEST_REPORT.md', 'SETUP_WINDOWS.md')

function Invoke-Check {
    param([string]$Name, [scriptblock]$Body)
    try {
        & $Body
        [void]$checks.Add([PSCustomObject]@{ Check = $Name; Result = 'PASS'; Detail = '' })
    } catch {
        [void]$checks.Add([PSCustomObject]@{ Check = $Name; Result = 'FAIL'; Detail = $_.Exception.Message })
    }
}

Invoke-Check 'Eight required documents, nonempty UTF-8' {
    foreach ($file in $requiredDocs) {
        $path = Join-Path $repoRoot ('docs/' + $file)
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing $file" }
        $content = [System.IO.File]::ReadAllText($path, $strictUtf8)
        if ($content.Length -lt 500) { throw "Insufficient content in $file" }
        if ($content.Contains([string][char]0xFFFD)) { throw "Invalid decoded character in $file" }
        $documents[$file] = $content
    }
}

Invoke-Check 'Thirteen functional requirements FR-01 through FR-13' {
    for ($number = 1; $number -le 13; $number++) {
        $id = 'FR-{0:D2}' -f $number
        if ($documents['MASTER_SPEC.md'] -notmatch ('(?m)^#{1,6}\s+.*\b' + $id + '\b')) { throw "Missing requirement heading $id" }
    }
}

Invoke-Check 'Role matrix and restaurant identity colors' {
    foreach ($token in @('CUSTOMER', 'STAFF', 'ADMIN', '#38261F', '#C6A667', '#F7F1E8', '#722F37')) {
        if (-not $documents['MASTER_SPEC.md'].Contains($token)) { throw "Missing specification token $token" }
    }
}

Invoke-Check 'Required technology decisions documented' {
    $content = ($documents.Values -join "`n")
    foreach ($token in @('React', 'Vite', 'TypeScript', 'Tailwind', 'React Router', 'TanStack Query', 'React Hook Form', 'Zod', 'Lucide', 'Axios', 'Express', 'Prisma', 'adapter-mssql', 'SQL Server', 'JWT', 'Nodemailer', 'Socket.IO', 'ExcelJS', 'Vitest', 'Supertest')) {
        if ($content -notmatch [regex]::Escape($token)) { throw "Missing technology $token" }
    }
}

Invoke-Check 'Exactly eighteen roadmap phase rows' {
    $ids = @([regex]::Matches($documents['ROADMAP.md'], '(?m)^\| PROMPT (\d{2}) \|') | ForEach-Object { $_.Groups[1].Value })
    $expected = @(0..17 | ForEach-Object { '{0:D2}' -f $_ })
    if (($ids -join ',') -ne ($expected -join ',')) { throw 'Roadmap phase IDs must be unique, ordered 00-17' }
    if ($documents['ROADMAP.md'] -notmatch '```mermaid') { throw 'Missing dependency diagram' }
    for ($number = 0; $number -le 17; $number++) {
        if ($documents['ROADMAP.md'] -notmatch ('P{0:D2}\[' -f $number)) { throw "Missing diagram node $number" }
    }
}

Invoke-Check 'Progress uses eighteen explicit phase states' {
    $rows = @([regex]::Matches($documents['PROGRESS.md'], '(?m)^\| PROMPT (\d{2}) \| (NOT_STARTED|IN_PROGRESS|PASS|BLOCKED) \|'))
    $ids = @($rows | ForEach-Object { $_.Groups[1].Value })
    $expected = @(0..17 | ForEach-Object { '{0:D2}' -f $_ })
    if (($ids -join ',') -ne ($expected -join ',')) { throw 'Progress must contain 18 phase rows with allowed states' }
    foreach ($row in $rows) {
        if ($row.Groups[1].Value -ne '00' -and $row.Groups[2].Value -eq 'PASS') { throw 'A future implementation phase was incorrectly marked PASS' }
    }
}

Invoke-Check 'Money, timezone and transaction contracts' {
    $content = ($documents.Values -join "`n")
    foreach ($token in @('Decimal', '18,0', 'Asia/Ho_Chi_Minh', 'UTC', 'SERIALIZABLE', 'sp_getapplock', 'Idempotency-Key')) {
        if ($content -notmatch [regex]::Escape($token)) { throw "Missing cross-cutting contract $token" }
    }
    if ($documents['DATABASE_DESIGN.md'] -match '(?m)^enum\s+\w+\s*\{') { throw 'Prisma enums must not be declared for SQL Server' }
}

Invoke-Check 'Local Markdown file links resolve inside this repository' {
    $files = @(Get-ChildItem -LiteralPath (Join-Path $repoRoot 'docs') -Filter '*.md')
    $files += Get-Item -LiteralPath (Join-Path $repoRoot 'README.md')
    foreach ($file in $files) {
        $content = [System.IO.File]::ReadAllText($file.FullName, $strictUtf8)
        foreach ($link in [regex]::Matches($content, '\[[^\]]*\]\(([^\)]+)\)')) {
            $target = $link.Groups[1].Value.Trim('<', '>')
            if ($target -match '^(https?://|mailto:|#)') { continue }
            $target = ($target -split '#', 2)[0]
            $target = [System.Uri]::UnescapeDataString($target)
            if ([string]::IsNullOrWhiteSpace($target)) { continue }
            $resolved = [System.IO.Path]::GetFullPath((Join-Path $file.DirectoryName $target))
            if (-not $resolved.StartsWith($repoRoot + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) { throw "Link escapes repository: $target" }
            if (-not (Test-Path -LiteralPath $resolved)) { throw "Broken link in $($file.Name): $target" }
        }
    }
}

Invoke-Check 'External configuration keys present; credential examples blank' {
    $envContent = [System.IO.File]::ReadAllText((Join-Path $repoRoot '.env.example'), $strictUtf8)
    foreach ($key in @('DATABASE_URL', 'SHADOW_DATABASE_URL', 'TEST_DATABASE_URL', 'DB_USER', 'DB_PASSWORD', 'JWT_ACCESS_SECRET', 'REFRESH_TOKEN_HMAC_SECRET', 'OTP_HMAC_SECRET', 'OUTBOX_ENCRYPTION_KEY', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'EMAIL_FROM', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SMS_API_KEY', 'VNPAY_TMN_CODE', 'VNPAY_HASH_SECRET', 'MOMO_PARTNER_CODE', 'MOMO_ACCESS_KEY', 'MOMO_SECRET_KEY')) {
        if ($envContent -notmatch ('(?m)^' + [regex]::Escape($key) + '=\s*$')) { throw "Credential must be present and blank: $key" }
    }
    foreach ($flag in @('MAIL_ENABLED', 'GOOGLE_ENABLED', 'SMS_ENABLED', 'VNPAY_ENABLED', 'MOMO_ENABLED')) {
        if ($envContent -notmatch ('(?m)^' + $flag + '=false\s*$')) { throw "Unconfigured integration must default disabled: $flag" }
    }
    if ($envContent -match '(?m)^VITE_\w*(SECRET|PASSWORD|PRIVATE_KEY)\w*=') { throw 'Private credential declared in public frontend environment' }
}

Invoke-Check 'Git repository is rooted in the project' {
    $gitRoot = & git -C $repoRoot rev-parse --show-toplevel
    if ($LASTEXITCODE -ne 0) { throw 'Git root lookup failed' }
    if ([System.IO.Path]::GetFullPath($gitRoot.Trim()) -ne $repoRoot) { throw 'Git root does not match project directory' }
}

Invoke-Check 'Ignore rules protect env, uploads, dependencies and DB backups' {
    $probes = @('.env', 'apps/api/.env', 'apps/web/.env.production', 'var/uploads/test.jpg', 'database-backup.bak', 'node_modules/pkg/index.js')
    # Native stdin from Windows PowerShell 5.1 adds CR to each path for this
    # Git command. Pass arguments directly so exact filenames are checked.
    $ignored = @(& git -C $repoRoot check-ignore --no-index -- $probes)
    if ($LASTEXITCODE -ne 0 -or $ignored.Count -ne $probes.Count) { throw 'Some sensitive/runtime paths are not ignored' }
    $exampleIgnored = & git -C $repoRoot check-ignore --no-index .env.example
    if ($LASTEXITCODE -ne 1) { throw '.env.example must remain versionable' }
}

Invoke-Check 'PROMPT 00 contains no application scaffold or database scripts' {
    foreach ($path in @('package.json', 'apps/web/package.json', 'apps/api/package.json', 'prisma/schema.prisma', 'apps/api/prisma/schema.prisma')) {
        if (Test-Path -LiteralPath (Join-Path $repoRoot $path)) { throw "Out-of-scope application file $path" }
    }
    $sqlFiles = @(Get-ChildItem -LiteralPath $repoRoot -Filter '*.sql' -File -Recurse | Where-Object { $_.FullName -notmatch '[\\/]\.git[\\/]' })
    if ($sqlFiles.Count -gt 0) { throw 'PROMPT 00 must not introduce migration execution scripts' }
}

Invoke-Check 'Markdown code fences are balanced' {
    foreach ($name in $requiredDocs) {
        $fenceCount = [regex]::Matches($documents[$name], '(?m)^```').Count
        if (($fenceCount % 2) -ne 0) { throw "Unbalanced code fences in $name" }
    }
}

Invoke-Check 'Authored text has no trailing whitespace or conflict markers' {
    $files = @((Join-Path $repoRoot 'README.md'), (Join-Path $repoRoot '.env.example'), (Join-Path $repoRoot '.gitignore'), $PSCommandPath)
    foreach ($name in $requiredDocs) { $files += Join-Path $repoRoot ('docs/' + $name) }
    foreach ($path in $files) {
        $content = [System.IO.File]::ReadAllText($path, $strictUtf8)
        if ($content -match '(?m)[\t ]+\r?$') { throw "Trailing whitespace in $path" }
        if ($content -match '(?m)^(<<<<<<< |=======\r?$|>>>>>>> )') { throw "Merge conflict marker in $path" }
    }
}

$checks | Format-Table -AutoSize -Wrap
$failed = @($checks | Where-Object { $_.Result -eq 'FAIL' }).Count
Write-Output ('Documentation checks: {0} PASS, {1} FAIL. Application tests: NOT RUN (PROMPT 00).' -f ($checks.Count - $failed), $failed)
if ($failed -gt 0) { exit 1 }
exit 0
