[CmdletBinding()]
param(
    [string]$OutDirectory = 'output/PiriTour-PirIA-Hostinger-v22',
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
$piritourRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$piritourPublic = Join-Path $piritourRoot 'frontend-php/public/piria'
$piritourGateway = Join-Path $piritourRoot 'frontend-php/src/CatalogueGateway.php'
$piritourChatGateway = Join-Path $piritourRoot 'frontend-php/src/ChatGateway.php'
$piritourOutputRoot = [System.IO.Path]::GetFullPath((Join-Path $piritourRoot 'output'))
$piritourOutput = [System.IO.Path]::GetFullPath($(if ([System.IO.Path]::IsPathRooted($OutDirectory)) { $OutDirectory } else { Join-Path $piritourRoot $OutDirectory }))
$piritourOutput = $piritourOutput.TrimEnd([char]92, [char]47)
$piritourZip = $piritourOutput + '.zip'
$piritourUtf8 = New-Object System.Text.UTF8Encoding($false)
$piritourPrivatePolicy = "Require all denied" + [Environment]::NewLine

if (!$piritourOutput.StartsWith($piritourOutputRoot + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'A pasta de entrega deve ficar dentro de output/. Use -OutDirectory output/PiriTour-PirIA-Hostinger-v23 para outra versão.'
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-PiriTourDigest([byte[]]$Bytes) {
    $piritourSha = [System.Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($piritourSha.ComputeHash($Bytes)).Replace('-', '') }
    finally { $piritourSha.Dispose() }
}

function Get-PiriTourInputs {
    $piritourRequired = @(
        'index.php', '.htaccess', '.user.ini', 'api/catalogue.php', 'api/chat.php',
        'assets/piria.css', 'assets/piria.js', 'assets/header.css', 'assets/integrations.css', 'assets/chat.css',
        'assets/customer-support.css', 'assets/assistant.css', 'assets/assistant.js', 'assets/mobile.css', 'assets/hero.css', 'assets/platform.css', 'assets/discovery.css', 'assets/conversation-motion.css', 'assets/conversation-motion.js', 'assets/participation.css',
        'assets/brand/platform/apresentacao.webp', 'assets/brand/platform/conversa.webp', 'assets/brand/platform/roteiro.webp',
        'assets/header-shape.svg', 'assets/header-shape-mobile.svg',
        'assets/fonts/manrope-latin.woff2',
        'assets/fonts/manrope-OFL.txt',
        'assets/brand/piria-logo.webp', 'assets/brand/piria-mascot.webp',
        'assets/brand/piria-symbol.png', 'assets/brand/piritur-logo.webp',
        'assets/brand/benefits/descoberta.webp', 'assets/brand/benefits/vitrine.webp',
        'assets/brand/benefits/atendimento.webp', 'assets/brand/benefits/reservas.webp',
        'assets/brand/benefits/integracoes.webp', 'assets/brand/benefits/oportunidades.webp',
        'assets/brand/benefits/multilingue.webp', 'assets/brand/benefits/apoio-vendas.webp',
        'assets/brand/integrations/artax-3d.webp', 'assets/brand/integrations/hsystem-3d.webp',
        'assets/brand/integrations/todeferias-3d.webp', 'assets/brand/integrations/paytour-3d.webp',
        'assets/brand/chat/visitor.webp', 'assets/brand/chat/piria-avatar.webp',
        'assets/brand/icons/cultura.webp', 'assets/brand/icons/natureza.webp',
        'assets/brand/icons/ponte.webp', 'assets/brand/icons/artesanato.webp',
        'assets/photos/cidade.webp', 'assets/photos/natureza.webp',
        'assets/photos/cultura.webp', 'assets/photos/hero-pirenopolis.webp',
        'assets/photos/hero-piri-panorama.webp', 'assets/photos/hero-piri-panorama-mobile.webp',
        'assets/photos/credits.json', 'assets/credits.txt'
    )
    foreach ($piritourRelative in $piritourRequired) {
        if (!(Test-Path -LiteralPath (Join-Path $piritourPublic $piritourRelative) -PathType Leaf)) {
            throw ('Arquivo obrigatório ausente: ' + $piritourRelative)
        }
    }
    if (!(Test-Path -LiteralPath $piritourGateway -PathType Leaf)) { throw 'Módulo privado do catálogo ausente.' }
    if (!(Test-Path -LiteralPath $piritourChatGateway -PathType Leaf)) { throw 'Módulo privado da conversa ausente.' }
    $piritourItems = @(Get-ChildItem -LiteralPath $piritourPublic -Recurse -Force)
    if ($piritourItems | Where-Object { $_.Attributes -band [System.IO.FileAttributes]::ReparsePoint }) {
        throw 'Links e junctions não podem fazer parte da entrega pública.'
    }
    $piritourInputs = @()
    foreach ($piritourFile in $piritourItems | Where-Object { !$_.PSIsContainer }) {
        $piritourRelative = $piritourFile.FullName.Substring($piritourPublic.Length + 1).Replace([char]92, [char]47)
        $piritourFixed = @('index.php', '.htaccess', '.user.ini', 'api/catalogue.php', 'api/chat.php', 'assets/fonts/manrope-OFL.txt', 'assets/photos/credits.json', 'assets/credits.txt')
        $piritourAsset = $piritourRelative -match '^assets/[A-Za-z0-9_./-]+\.(?:css|js|webp|png|jpe?g|svg|woff2|ico)$'
        if ($piritourRelative.Contains('..') -or (!$piritourAsset -and $piritourFixed -notcontains $piritourRelative)) {
            throw ('Arquivo fora do escopo da página pública: ' + $piritourRelative)
        }
        if ($piritourFile.Length -eq 0) { throw ('Arquivo vazio: ' + $piritourRelative) }
        if ($piritourFile.Extension -match '^\.(php|css|js|json)$') {
            $piritourText = [System.IO.File]::ReadAllText($piritourFile.FullName)
            if ($piritourText -match '-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|x-amz-signature=|x-amz-credential=' -or $piritourText -match '(?i)(?:api_key|client_secret|password)\s*=\s*[''"][^''"]{8,}[''"]') {
                throw ('Conteúdo privado inesperado em: ' + $piritourRelative)
            }
        }
        $piritourInputs += [pscustomobject]@{
            Source = $piritourFile.FullName
            Relative = $piritourRelative
            Entry = 'piria/' + $piritourRelative
            Length = $piritourFile.Length
            SHA256 = (Get-FileHash -LiteralPath $piritourFile.FullName -Algorithm SHA256).Hash
        }
    }
    $piritourGatewayText = [System.IO.File]::ReadAllText($piritourGateway)
    if ($piritourGatewayText -match '-----BEGIN (?:RSA |EC )?PRIVATE KEY-----') { throw 'O módulo privado contém material de chave.' }
    $piritourInputs += [pscustomobject]@{
        Source = $piritourGateway
        Relative = '_app/CatalogueGateway.php'
        Entry = 'piria/_app/CatalogueGateway.php'
        Length = (Get-Item -LiteralPath $piritourGateway).Length
        SHA256 = (Get-FileHash -LiteralPath $piritourGateway -Algorithm SHA256).Hash
    }
    $piritourChatGatewayText = [System.IO.File]::ReadAllText($piritourChatGateway)
    if ($piritourChatGatewayText -match '-----BEGIN (?:RSA |EC )?PRIVATE KEY-----') { throw 'O módulo privado contém material de chave.' }
    $piritourInputs += [pscustomobject]@{
        Source = $piritourChatGateway
        Relative = '_app/ChatGateway.php'
        Entry = 'piria/_app/ChatGateway.php'
        Length = (Get-Item -LiteralPath $piritourChatGateway).Length
        SHA256 = (Get-FileHash -LiteralPath $piritourChatGateway -Algorithm SHA256).Hash
    }
    $piritourPolicyBytes = $piritourUtf8.GetBytes($piritourPrivatePolicy)
    $piritourInputs += [pscustomobject]@{
        Source = $null
        Relative = '_app/.htaccess'
        Entry = 'piria/_app/.htaccess'
        Length = $piritourPolicyBytes.Length
        SHA256 = Get-PiriTourDigest $piritourPolicyBytes
    }
    if (($piritourInputs | Measure-Object -Property Length -Sum).Sum -gt 50MB) { throw 'A entrega excede 50 MiB; confira os arquivos de mídia.' }
    return $piritourInputs
}

function Test-PiriTourArchive([array]$Inputs) {
    if (!(Test-Path -LiteralPath $piritourZip -PathType Leaf)) { throw 'ZIP da entrega ausente.' }
    $piritourExpected = @{}
    foreach ($piritourInput in $Inputs) { $piritourExpected[$piritourInput.Entry] = $piritourInput }
    $piritourArchive = [System.IO.Compression.ZipFile]::OpenRead($piritourZip)
    try {
        if ($piritourArchive.Entries.Count -ne $piritourExpected.Count) { throw 'A lista de arquivos do ZIP diverge da entrega.' }
        $piritourSeen = @{}
        foreach ($piritourEntry in $piritourArchive.Entries) {
            if (!$piritourExpected.ContainsKey($piritourEntry.FullName) -or $piritourSeen.ContainsKey($piritourEntry.FullName) -or !$piritourEntry.FullName.StartsWith('piria/')) {
                throw ('Entrada inesperada no ZIP: ' + $piritourEntry.FullName)
            }
            $piritourSeen[$piritourEntry.FullName] = $true
            $piritourInput = $piritourExpected[$piritourEntry.FullName]
            if ($piritourEntry.Length -ne $piritourInput.Length) { throw ('Tamanho divergente: ' + $piritourEntry.FullName) }
            $piritourStream = $piritourEntry.Open()
            $piritourSha = [System.Security.Cryptography.SHA256]::Create()
            try { $piritourDigest = [BitConverter]::ToString($piritourSha.ComputeHash($piritourStream)).Replace('-', '') }
            finally { $piritourSha.Dispose(); $piritourStream.Dispose() }
            if ($piritourDigest -ne $piritourInput.SHA256) { throw ('Conteúdo divergente: ' + $piritourEntry.FullName) }
        }
    } finally { $piritourArchive.Dispose() }
}

$piritourInputs = @(Get-PiriTourInputs)
if ($Check) {
    if (Test-Path -LiteralPath $piritourZip) {
        Test-PiriTourArchive $piritourInputs
        $piritourArchiveState = 'verified'
    } else { $piritourArchiveState = 'not_created' }
    [pscustomobject]@{ Mode = 'check'; InputFiles = $piritourInputs.Count; InputBytes = ($piritourInputs | Measure-Object -Property Length -Sum).Sum; Archive = $piritourArchiveState; Writes = 0 } | ConvertTo-Json
    return
}
if ((Test-Path -LiteralPath $piritourOutput) -or (Test-Path -LiteralPath $piritourZip)) {
    throw 'Essa versão de entrega já existe. Nada foi apagado. Use -OutDirectory output/PiriTour-PirIA-Hostinger-v23 para gerar outra.'
}
$piritourTarget = Join-Path $piritourOutput 'piria'
[System.IO.Directory]::CreateDirectory($piritourTarget) | Out-Null
foreach ($piritourInput in $piritourInputs) {
    $piritourDestination = Join-Path $piritourTarget $piritourInput.Relative
    [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($piritourDestination)) | Out-Null
    if ($piritourInput.Source) { [System.IO.File]::Copy($piritourInput.Source, $piritourDestination, $false) }
    else { [System.IO.File]::WriteAllText($piritourDestination, $piritourPrivatePolicy, $piritourUtf8) }
}
$piritourZipStream = [System.IO.File]::Open($piritourZip, [System.IO.FileMode]::CreateNew)
$piritourZipArchive = New-Object System.IO.Compression.ZipArchive($piritourZipStream, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($piritourInput in $piritourInputs) {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($piritourZipArchive, (Join-Path $piritourTarget $piritourInput.Relative), $piritourInput.Entry, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally { $piritourZipArchive.Dispose(); $piritourZipStream.Dispose() }
Test-PiriTourArchive $piritourInputs
[pscustomobject]@{ Folder = $piritourOutput; Zip = $piritourZip; RootFolder = 'piria'; FilesVerified = $piritourInputs.Count; ZipBytes = (Get-Item -LiteralPath $piritourZip).Length; SHA256 = (Get-FileHash -LiteralPath $piritourZip -Algorithm SHA256).Hash } | ConvertTo-Json
