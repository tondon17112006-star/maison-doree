$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Push-Location -LiteralPath $taskRoot
$taskPasswords = @{}
try {
    foreach ($taskRole in @('ADMIN', 'STAFF', 'CUSTOMER')) {
        $taskSecure = Read-Host "Existing $taskRole password (hidden; never sent to chat or saved)" -AsSecureString
        $taskPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($taskSecure)
        try { $taskPasswords[$taskRole] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($taskPointer) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($taskPointer); $taskSecure.Dispose() }
    }
    $taskJson = $taskPasswords | ConvertTo-Json -Compress
    # UTF-8 stdin only, not command arguments/env/files; support Unicode passwords.
    $taskStart = New-Object Diagnostics.ProcessStartInfo
    $taskStart.FileName = (Get-Command node).Source
    $taskStart.Arguments = '--import tsx scripts/test-staging-login.ts --stdin'
    $taskStart.WorkingDirectory = $taskRoot
    $taskStart.UseShellExecute = $false
    $taskStart.CreateNoWindow = $true
    $taskStart.RedirectStandardInput = $true
    $taskProcess = New-Object Diagnostics.Process
    $taskProcess.StartInfo = $taskStart
    [void]$taskProcess.Start()
    $taskBytes = [Text.Encoding]::UTF8.GetBytes($taskJson)
    $taskPipe = $taskProcess.StandardInput.BaseStream
    $taskPipe.Write($taskBytes, 0, $taskBytes.Length)
    $taskPipe.Flush()
    $taskPipe.Close()
    [Array]::Clear($taskBytes, 0, $taskBytes.Length)
    $taskPasswords.Clear(); $taskJson = $null
    $taskProcess.WaitForExit()
    $taskResult = $taskProcess.ExitCode
    $taskProcess.Dispose()
    if ($taskResult -ne 0) { throw 'Staging login check BLOCKED. See the sanitized login-report.json; no passwords printed.' }
} finally {
    $taskPasswords.Clear(); $taskJson = $null
    Pop-Location
}
