# Sets up Joana, then starts the bot. Joana.cmd pauses after this, so an error stays on screen.
# Joana.cmd passes the .env path when it runs from outside the checkout
param([string]$EnvFile)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location (Join-Path $PSScriptRoot '..')
$Root = (Get-Location).Path
if (-not $EnvFile) { $EnvFile = Join-Path $Root '.env' }
# curl.exe and tar.exe use the process folder, which Set-Location does not change
[IO.Directory]::SetCurrentDirectory($Root)

$NodeVersion = '22.23.5'
$NodeSha256 = '4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3'
$VcRedistUrl = 'https://aka.ms/vs/17/release/vc_redist.x64.exe'
$VcRedistMinimum = [version]'14.40'
# 3010: installed, reboot pending. 1638: a newer version is already there.
$VcRedistExitCodes = 0, 1638, 3010

try {
    New-Item -ItemType Directory -Force downloads | Out-Null

    # 1. Settings: the user pastes the token into .env
    if (-not (Test-Path $EnvFile)) {
        Copy-Item .env.example $EnvFile
        # Windows 11 Notepad returns at once, so -Wait would not wait
        # PowerShell 5.1 does not quote -ArgumentList, so a path with a space would split
        Start-Process notepad -ArgumentList "`"$EnvFile`""
        Read-Host 'Paste the token after DISCORD_TOKEN= in Notepad, save, then press Enter here'
    }

    # 2. Node: the bundled copy runs npm and the bot, so nothing is installed system-wide
    if (-not (Test-Path node\node.exe)) {
        $zip = 'downloads\node.zip'
        curl.exe -fL -o "$zip.part" "https://nodejs.org/dist/v$NodeVersion/node-v$NodeVersion-win-x64.zip"
        if ($LASTEXITCODE -ne 0) { throw "Could not download Node (curl exit code $LASTEXITCODE)." }
        $hash = (Get-FileHash "$zip.part" -Algorithm SHA256).Hash
        if ($hash -ne $NodeSha256) {
            Remove-Item "$zip.part"
            throw "The Node download is corrupt: its SHA-256 is $hash."
        }
        Move-Item "$zip.part" $zip -Force
        # node.stage is renamed to node last, so an interrupted unpack is redone on the next start
        Remove-Item node.stage -Recurse -Force -ErrorAction SilentlyContinue
        New-Item -ItemType Directory node.stage | Out-Null
        tar.exe -xf $zip -C node.stage --strip-components=1
        if ($LASTEXITCODE -ne 0) { throw "Could not unpack Node (tar exit code $LASTEXITCODE)." }
        Remove-Item $zip
        # A node folder without node.exe (say, quarantined) would block the rename
        Remove-Item node -Recurse -Force -ErrorAction SilentlyContinue
        Rename-Item node.stage node
    }

    # 3. Packages. npm's install scripts call node by name, and the bot needs ffmpeg and yt-dlp from bin
    $env:Path = "$Root\node;$Root\bin;$env:Path"
    $lockFile = Join-Path $Root 'package-lock.json'
    $installed = Join-Path $Root 'node_modules\.package-lock.json'
    if (-not (Test-Path $installed) -or (Get-Item $installed).LastWriteTime -lt (Get-Item $lockFile).LastWriteTime) {
        & node\npm.cmd ci --omit=dev
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed (exit code $LASTEXITCODE)." }
    }

    # 4. Visual C++ runtime: the native packages need it, and Windows does not always have it
    $vc = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64' -ErrorAction SilentlyContinue
    $vcOk = $vc -and ($vc.Installed -eq 1) -and ([version]"$($vc.Major).$($vc.Minor)" -ge $VcRedistMinimum)
    if (-not $vcOk) {
        $vcExe = 'downloads\vc_redist.x64.exe'
        curl.exe -fL -o $vcExe $VcRedistUrl
        if ($LASTEXITCODE -ne 0) { throw "Could not download the Visual C++ Redistributable (curl exit code $LASTEXITCODE)." }
        # It runs as admin and has no pinned hash, so it must carry Microsoft's signature
        $signature = Get-AuthenticodeSignature $vcExe
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike '*O=Microsoft Corporation*') {
            Remove-Item $vcExe
            throw 'The Visual C++ Redistributable download is not signed by Microsoft.'
        }
        # Installing needs administrator rights, so Windows asks once
        $install = Start-Process -FilePath $vcExe -ArgumentList '/install', '/passive', '/norestart' -Verb RunAs -Wait -PassThru
        if ($install.ExitCode -notin $VcRedistExitCodes) { throw "The Visual C++ Redistributable failed (exit code $($install.ExitCode))." }
        Remove-Item $vcExe
    }

    # 5. Speech model, ffmpeg, yt-dlp, then yt-dlp update
    & node\node.exe --import tsx windows\setup.ts
    if ($LASTEXITCODE -ne 0) { throw "Setup failed (exit code $LASTEXITCODE)." }

    # 6. The bot runs in this window, so closing the window stops it
    & node\node.exe "--env-file-if-exists=$EnvFile" --import tsx src\index.ts
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
