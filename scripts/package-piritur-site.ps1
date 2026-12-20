[CmdletBinding()]
param(
    [string]$OutDirectory = 'output/PiriTur-Site-Hostinger-v28',
    [string]$PrivateConfig = '',
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
$piriturRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$piriturPublic = Join-Path $piriturRoot 'frontend-php/public'
$piriturOutputRoot = [System.IO.Path]::GetFullPath((Join-Path $piriturRoot 'output'))
$piriturOutput = [System.IO.Path]::GetFullPath($(if ([System.IO.Path]::IsPathRooted($OutDirectory)) { $OutDirectory } else { Join-Path $piriturRoot $OutDirectory })).TrimEnd([char]92, [char]47)
$piriturZip = $piriturOutput + '.zip'
$piriturUtf8 = New-Object System.Text.UTF8Encoding($false)
$piriturPrivatePolicy = "Require all denied" + [Environment]::NewLine
$piriturMaxBytes = 50MB

if (!$piriturOutput.StartsWith($piriturOutputRoot + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'A entrega deve ficar dentro de output/. Use -OutDirectory output/PiriTur-Site-Hostinger-v18 para outra versao.'
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Assert-PiriTurNoReparsePoint([string]$Path) {
    $piriturAncestor = [System.IO.Path]::GetFullPath($Path)
    while ($piriturAncestor) {
        if (Test-Path -LiteralPath $piriturAncestor) {
            $piriturItem = Get-Item -LiteralPath $piriturAncestor -Force
            if ($piriturItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
                throw ('Links e junctions nao sao permitidos: ' + $piriturAncestor)
            }
        }
        $piriturParent = [System.IO.Path]::GetDirectoryName($piriturAncestor)
        if ($piriturParent -eq $piriturAncestor) { break }
        $piriturAncestor = $piriturParent
    }
}

function Get-PiriTurDigest([byte[]]$Bytes) {
    $piriturSha = [System.Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($piriturSha.ComputeHash($Bytes)).Replace('-', '') }
    finally { $piriturSha.Dispose() }
}

function Test-PiriTurPublicEntry([string]$Entry) {
    if ($Entry.Contains('..') -or $Entry.Contains('\') -or $Entry.StartsWith('/')) { return $false }
    $piriturFixed = @(
        'index.php', 'favicon.ico', '.htaccess', '.user.ini',
        'painel/index.php', 'painel/api.php', 'painel/.htaccess', 'painel/.user.ini', 'painel/ativar/index.php',
        'cadastro/index.php', 'cadastro/api.php', 'diarias/index.php', 'diarias/api.php',
        'testar/index.php', 'testar/api.php', 'testar/.htaccess', 'testar/shell.html', 'testar/agent-test.css', 'testar/client-chat.js',
        'assets/piritur/credits.json', 'assets/piritur/credits.txt',
        'piria/index.php', 'piria/.htaccess', 'piria/.user.ini',
        'explorar/index.php', 'piria/api/directory.php', 'piria/api/catalogue.php', 'piria/api/experiences.php', 'piria/api/booking.php', 'piria/api/events.php', 'piria/api/chat.php', 'piria/api/chat-progress.php', 'piria/reservar/index.php', 'piria/avaliar/index.php',
        'piria/assets/orbit/hero.html', 'piria/assets/fonts/inter-OFL.txt', 'piria/assets/fonts/newsreader-OFL.txt',
        'piria/assets/fonts/manrope-OFL.txt', 'piria/assets/photos/credits.json', 'piria/assets/credits.txt'
    )
    if ($piriturFixed -ccontains $Entry) { return $true }
    return $Entry -cmatch '^(?:assets/piritur|piria/assets|cadastro/assets)/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+\.(?:css|js|webp|png|jpe?g|svg|woff2?|ico)$' `
        -or $Entry -cmatch '^assets/piritur/fonts/[A-Za-z0-9_-]+-OFL\.txt$' `
        -or $Entry -cmatch '^painel/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+\.(?:css|js|html|webp|png|jpe?g|svg|woff2?|ico)$' `
        -or $Entry -ceq 'painel/assets/manrope-OFL.txt'
}

function Test-PiriTurArchiveEntry([string]$Entry) {
    return (Test-PiriTurPublicEntry $Entry) -or $Entry -cin @(
        'piria/_app/DayWorkGateway.php', 'piria/_app/CatalogueGateway.php', 'piria/_app/data/directory.json', 'piria/_app/ChatGateway.php', 'piria/_app/ChatProgressGateway.php', 'piria/_app/CheckoutGateway.php', 'piria/_app/ExperienceGateway.php', 'piria/_app/BookingGateway.php', 'piria/_app/MetricsGateway.php', 'piria/_app/RegistrationGateway.php', 'piria/_app/BackendConfig.php', 'piria/_app/PanelGateway.php', 'piria/_app/AgentTestGateway.php', 'piria/_app/.htaccess', '.piritur/backend.php', '.piritur/.htaccess'
    )
}

function Get-PiriTurTextInput([string]$Text, [string]$Entry) {
    $piriturData = $piriturUtf8.GetBytes($Text)
    return [pscustomobject]@{ Entry = $Entry; Bytes = $piriturData; Length = $piriturData.Length; SHA256 = Get-PiriTurDigest $piriturData }
}

function Get-PiriTurPanelInputs {
    $piriturPanelSource = Join-Path $piriturRoot 'public/nagabot'
    $piriturFiles = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($piriturTemplate in @(@('index.html', 'painel/shell.html'), @('activate.html', 'painel/ativar/shell.html'))) {
        $piriturUi = [IO.File]::ReadAllText((Join-Path $piriturPanelSource $piriturTemplate[0]))
        $piriturUi = $piriturUi.Replace('/assets/brand/favicon.png"', '/assets/brand/favicon.png?v=piritur-matriz-1"').Replace('/assets/brand/apple-touch-icon.png"', '/assets/brand/apple-touch-icon.png?v=piritur-matriz-1"')
        foreach ($piriturMatch in [regex]::Matches($piriturUi, '(?:href|src)="/([a-z0-9-]+\.(?:css|js))(?:\?[^" ]*)?"')) { [void]$piriturFiles.Add($piriturMatch.Groups[1].Value) }
        $piriturUi = $piriturUi.Replace('name="piritur-panel-base" content="/"', 'name="piritur-panel-base" content="/painel/"')
        $piriturUi = [regex]::Replace($piriturUi, '(href|src)="/(assets/[^" ]+|[a-z0-9-]+\.(?:css|js)(?:\?[^" ]*)?)"', '$1="/painel/$2"')
        if ($piriturUi -match '\.railway\.app') { throw 'O HTML do painel ainda contem um endereco de infraestrutura.' }
        Get-PiriTurTextInput $piriturUi $piriturTemplate[1]
    }
    foreach ($piriturFile in $piriturFiles) {
        $piriturInput = Get-PiriTurInput (Join-Path $piriturPanelSource $piriturFile) ('painel/' + $piriturFile)
        if ($piriturFile.EndsWith('.css')) {
            $piriturStyle = [Text.Encoding]::UTF8.GetString($piriturInput.Bytes).Replace('/assets/', '/painel/assets/')
            Get-PiriTurTextInput $piriturStyle ('painel/' + $piriturFile)
        } else { $piriturInput }
    }
    foreach ($piriturAsset in Get-ChildItem -LiteralPath (Join-Path $piriturPanelSource 'assets/icons') -File) {
        Get-PiriTurInput $piriturAsset.FullName ('painel/assets/icons/' + $piriturAsset.Name)
    }
    foreach ($piriturBrand in @('favicon.png', 'apple-touch-icon.png', 'piritur-matriz-assinatura-v10.webp', 'piria-avatar.webp')) {
        $piriturBrandSource = if ($piriturBrand -in @('favicon.png', 'apple-touch-icon.png')) { Join-Path $piriturPublic ('assets/piritur/brand/' + $piriturBrand) } else { Join-Path $piriturPanelSource ('assets/brand/' + $piriturBrand) }
        Get-PiriTurInput $piriturBrandSource ('painel/assets/brand/' + $piriturBrand)
    }
    Get-PiriTurInput (Join-Path $piriturRoot 'public/reservapiri/manrope-latin.woff2') 'painel/assets/manrope-latin.woff2'
    Get-PiriTurInput (Join-Path $piriturPublic 'piria/assets/fonts/manrope-OFL.txt') 'painel/assets/manrope-OFL.txt'
}

function Get-PiriTurInput([string]$Source, [string]$Entry) {
    Assert-PiriTurNoReparsePoint $Source
    $piriturFile = Get-Item -LiteralPath $Source -Force
    if ($piriturFile.PSIsContainer -or $piriturFile.Length -eq 0 -or $piriturFile.Length -gt $piriturMaxBytes) {
        throw ('Arquivo ausente, vazio ou grande demais: ' + $Entry)
    }
    # Scan, hash and write the same bytes, even if another process edits a source later.
    $piriturBytes = [System.IO.File]::ReadAllBytes($piriturFile.FullName)
    $piriturText = [System.Text.Encoding]::UTF8.GetString($piriturBytes)
    if ($piriturText -match '-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?i)x-amz-(?:signature|credential)=' `
        -or $piriturText -match '(?i)(?:api[_-]?key|client[_-]?secret|password|access[_-]?token|refresh[_-]?token|private[_-]?key)\s*[''"]?\s*[:=]\s*[''"][^''"\r\n]{8,}[''"]' `
        -or $piriturText -match '(?i)"type"\s*:\s*"service_account"|Bearer\s+[A-Za-z0-9_.-]{16,}' `
        -or $piriturText -cmatch '(?:AKIA|ASIA)[A-Z0-9]{16}') {
        throw ('Conteudo privado inesperado em: ' + $Entry)
    }
    return [pscustomobject]@{
        Entry = $Entry
        Bytes = $piriturBytes
        Length = $piriturBytes.Length
        SHA256 = Get-PiriTurDigest $piriturBytes
    }
}

function Get-PiriTurInputs {
    $piriturRequired = @(
        'index.php', 'favicon.ico', '.htaccess', '.user.ini',
        'painel/index.php', 'painel/api.php', 'painel/.htaccess', 'painel/.user.ini', 'painel/ativar/index.php',
        'cadastro/index.php', 'cadastro/api.php', 'cadastro/assets/client-registration.js', 'cadastro/assets/client-registration.css',
        'assets/piritur/site.css', 'assets/piritur/site.js', 'assets/piritur/explore.js',
        'assets/piritur/partner-gallery.css', 'assets/piritur/partner-gallery.js',
        'assets/piritur/design.css', 'assets/piritur/carousel.css', 'assets/piritur/carousel.js', 'assets/piritur/companion.css',
        'assets/piritur/fonts/fraunces-latin.woff2', 'assets/piritur/fonts/fraunces-OFL.txt',
        'assets/piritur/photos/carousel/ponte-carmo.webp', 'assets/piritur/photos/carousel/parque-pireneus.webp', 'assets/piritur/photos/carousel/anoitecer-pireneus.webp',
        'assets/piritur/brand/piritur.webp', 'assets/piritur/credits.json',
        'assets/piritur/brand/favicon.svg', 'assets/piritur/brand/favicon.png', 'assets/piritur/brand/apple-touch-icon.png',
        'assets/piritur/photos/casario.webp', 'assets/piritur/photos/cidade.webp',
        'assets/piritur/photos/natureza.webp', 'assets/piritur/photos/cultura.webp',
        'piria/index.php', 'piria/.htaccess', 'piria/.user.ini', 'piria/api/catalogue.php', 'piria/api/chat.php', 'piria/api/chat-progress.php', 'piria/reservar/index.php',
        'piria/avaliar/index.php', 'piria/assets/avaliar.css', 'piria/assets/avaliar.js',
        'piria/assets/piria.css', 'piria/assets/piria.js', 'piria/assets/circuits.css', 'piria/assets/header.css', 'piria/assets/integrations.css', 'piria/assets/chat.css',
        'piria/assets/customer-support.css', 'piria/assets/assistant.css', 'piria/assets/assistant.js', 'piria/assets/flow-frame.css', 'piria/assets/flow-frame.js', 'piria/assets/mobile.css', 'piria/assets/hero.css', 'piria/assets/platform.css', 'piria/assets/discovery.css', 'piria/assets/conversation-motion.css', 'piria/assets/conversation-motion.js', 'piria/assets/participation.css',
        'piria/assets/brand/platform/apresentacao.webp', 'piria/assets/brand/platform/conversa.webp', 'piria/assets/brand/platform/roteiro.webp',
        'piria/assets/header-shape.svg', 'piria/assets/header-shape-mobile.svg',
        'piria/assets/fonts/manrope-latin.woff2', 'piria/assets/fonts/manrope-OFL.txt',
        'piria/assets/orbit/hero.html', 'piria/assets/orbit/hero.js', 'piria/assets/orbit/hero.css',
        'piria/assets/orbit/matriz.webp', 'piria/assets/orbit/abade.webp', 'piria/assets/brand/piria-frente.webp',
        'piria/assets/orbit/mascaras.webp', 'piria/assets/orbit/vista.webp', 'piria/assets/orbit/babilonia.webp',
        'piria/assets/orbit/trilha.webp', 'piria/assets/orbit/cerrado.webp', 'piria/assets/orbit/queda.webp',
        'piria/assets/orbit/ponte.webp', 'piria/assets/orbit/cavalhadas.webp', 'piria/assets/orbit/rua.webp',
        'piria/assets/orbit/pireneus.webp', 'piria/assets/orbit/anoitecer.webp',
        'piria/assets/fonts/orbit-inter.woff2', 'piria/assets/fonts/orbit-newsreader.woff2', 'piria/assets/fonts/orbit-newsreader-italic.woff2',
        'piria/assets/fonts/inter-OFL.txt', 'piria/assets/fonts/newsreader-OFL.txt',
        'piria/assets/brand/piria-logo.webp', 'piria/assets/brand/piria-mascot.webp', 'piria/assets/brand/piria-symbol.png', 'piria/assets/brand/piritur-logo.webp',
        'piria/assets/brand/benefits/descoberta.webp', 'piria/assets/brand/benefits/vitrine.webp',
        'piria/assets/brand/benefits/atendimento.webp', 'piria/assets/brand/benefits/reservas.webp',
        'piria/assets/brand/benefits/integracoes.webp', 'piria/assets/brand/benefits/oportunidades.webp',
        'piria/assets/brand/benefits/multilingue.webp', 'piria/assets/brand/benefits/apoio-vendas.webp',
        'piria/assets/brand/integrations/artax-3d.webp', 'piria/assets/brand/integrations/hsystem-3d.webp',
        'piria/assets/brand/integrations/todeferias-3d.webp', 'piria/assets/brand/integrations/paytour-3d.webp',
        'piria/assets/brand/chat/visitor.webp', 'piria/assets/brand/chat/piria-avatar.webp',
        'piria/assets/brand/icons/cultura.webp', 'piria/assets/brand/icons/natureza.webp',
        'piria/assets/brand/icons/ponte.webp', 'piria/assets/brand/icons/artesanato.webp',
        'piria/assets/photos/cidade.webp', 'piria/assets/photos/natureza.webp', 'piria/assets/photos/cultura.webp',
        'piria/assets/photos/hero-pirenopolis.webp', 'piria/assets/photos/hero-piri-panorama.webp',
        'piria/assets/photos/hero-piri-panorama-mobile.webp', 'piria/assets/photos/credits.json', 'piria/assets/credits.txt'
    )
    Assert-PiriTurNoReparsePoint $piriturPublic
    foreach ($piriturRelative in $piriturRequired) {
        if (!(Test-Path -LiteralPath (Join-Path $piriturPublic $piriturRelative) -PathType Leaf)) {
            throw ('Arquivo obrigatorio ausente: ' + $piriturRelative)
        }
    }
    $piriturInputs = New-Object 'System.Collections.Generic.List[object]'
    $piriturDirectories = New-Object 'System.Collections.Generic.Stack[string]'
    $piriturDirectories.Push($piriturPublic)
    [long]$piriturTotal = 0
    while ($piriturDirectories.Count -gt 0) {
        $piriturDirectory = $piriturDirectories.Pop()
        # Inspect each directory before descending: never recurse through a junction.
        foreach ($piriturItem in Get-ChildItem -LiteralPath $piriturDirectory -Force) {
            if ($piriturItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
                throw ('Links e junctions nao podem fazer parte da entrega: ' + $piriturItem.Name)
            }
            $piriturRelative = $piriturItem.FullName.Substring($piriturPublic.Length + 1).Replace([char]92, [char]47)
            if ($piriturItem.PSIsContainer) {
                if ($piriturRelative -cnotmatch '^(?:diarias|testar|explorar|assets|assets/piritur(?:/[A-Za-z0-9_-]+)*|piria|piria/api|piria/reservar|piria/avaliar|piria/assets(?:/[A-Za-z0-9_-]+)*|cadastro|cadastro/assets|painel|painel/ativar)$') {
                    throw ('Pasta fora do escopo publico: ' + $piriturRelative)
                }
                $piriturDirectories.Push($piriturItem.FullName)
                continue
            }
            if (!(Test-PiriTurPublicEntry $piriturRelative)) { throw ('Arquivo fora do escopo publico: ' + $piriturRelative) }
            $piriturTotal += $piriturItem.Length
            if ($piriturTotal -gt $piriturMaxBytes) { throw 'A entrega excede 50 MiB; confira os arquivos de midia.' }
            $piriturInputs.Add((Get-PiriTurInput $piriturItem.FullName $piriturRelative))
        }
    }
    foreach ($piriturPanelInput in Get-PiriTurPanelInputs) { $piriturInputs.Add($piriturPanelInput) }
    foreach ($piriturGateway in @('DayWorkGateway.php', 'CatalogueGateway.php', 'ChatGateway.php', 'ChatProgressGateway.php', 'CheckoutGateway.php', 'ExperienceGateway.php', 'BookingGateway.php', 'MetricsGateway.php', 'RegistrationGateway.php', 'BackendConfig.php', 'PanelGateway.php', 'AgentTestGateway.php')) {
        $piriturSource = Join-Path $piriturRoot ('frontend-php/src/' + $piriturGateway)
        if (!(Test-Path -LiteralPath $piriturSource -PathType Leaf)) { throw ('Modulo privado ausente: ' + $piriturGateway) }
        $piriturInputs.Add((Get-PiriTurInput $piriturSource ('piria/_app/' + $piriturGateway)))
    }
    $piriturInputs.Add((Get-PiriTurInput (Join-Path $piriturRoot 'frontend-php/src/data/directory.json') 'piria/_app/data/directory.json'))
    $piriturPolicyBytes = $piriturUtf8.GetBytes($piriturPrivatePolicy)
    $piriturInputs.Add([pscustomobject]@{
        Entry = 'piria/_app/.htaccess'
        Bytes = $piriturPolicyBytes
        Length = $piriturPolicyBytes.Length
        SHA256 = Get-PiriTurDigest $piriturPolicyBytes
    })
    if ($PrivateConfig) {
        $piriturPrivatePath = [IO.Path]::GetFullPath($PrivateConfig)
        Assert-PiriTurNoReparsePoint $piriturPrivatePath
        if (!$piriturPrivatePath.StartsWith($piriturOutputRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'A configuracao privada deve ser um arquivo de entrega dentro de output/.' }
        $piriturPrivateText = [IO.File]::ReadAllText($piriturPrivatePath)
        if ($piriturPrivateText.Length -gt 4096 -or $piriturPrivateText -notmatch '(?s)\A<\?php\s+declare\(strict_types=1\);\s+return\s*\[\s*(?:''(?:backend_url|bridge_key|public_origin|preview_origin)''\s*=>\s*''[A-Za-z0-9:/._-]+''\s*,\s*){3,4}\];\s*\z') { throw 'Formato inesperado da configuracao privada.' }
        foreach ($piriturKey in @('backend_url', 'bridge_key', 'public_origin', 'preview_origin')) {
            $piriturKeyCount = [regex]::Matches($piriturPrivateText, "'$piriturKey'\s*=>").Count
            if ($piriturKeyCount -gt 1 -or ($piriturKeyCount -eq 0 -and $piriturKey -ne 'preview_origin')) { throw 'Campo privado ausente ou duplicado.' }
        }
        if ($piriturPrivateText -notmatch "'bridge_key'\s*=>\s*'[A-Za-z0-9_-]{32,256}'") { throw 'A ponte privada exige uma chave valida.' }
        # Older bundles included the developer's HTTP preview in the production
        # allowlist. BackendConfig already provides its own local test origin.
        $piriturPrivateText = $piriturPrivateText -creplace "'preview_origin'\s*=>\s*'http://(?:127\.0\.0\.1|localhost):8086'\s*,", ''
        if ($piriturPrivateText -match "'preview_origin'\s*=>" -and $piriturPrivateText -cnotmatch "'preview_origin'\s*=>\s*'https://[A-Za-z0-9.-]+[.][a-zA-Z]{2,}(?::443)?/?'") { throw 'A origem de previa deve usar um dominio HTTPS valido.' }
        $piriturInputs.Add((Get-PiriTurTextInput $piriturPrivateText '.piritur/backend.php'))
        $piriturInputs.Add((Get-PiriTurTextInput $piriturPrivatePolicy '.piritur/.htaccess'))
    }
    if (($piriturInputs | Measure-Object -Property Length -Sum).Sum -gt $piriturMaxBytes) { throw 'A entrega excede 50 MiB.' }
    return $piriturInputs | Sort-Object Entry
}

function Test-PiriTurArchive([array]$Inputs) {
    if (!(Test-Path -LiteralPath $piriturZip -PathType Leaf)) { throw 'ZIP da entrega ausente.' }
    Assert-PiriTurNoReparsePoint $piriturZip
    $piriturExpected = @{}
    foreach ($piriturInput in $Inputs) {
        if ($piriturExpected.ContainsKey($piriturInput.Entry) -or !(Test-PiriTurArchiveEntry $piriturInput.Entry)) {
            throw ('Entrada duplicada ou nao permitida: ' + $piriturInput.Entry)
        }
        $piriturExpected[$piriturInput.Entry] = $piriturInput
    }
    $piriturArchive = [System.IO.Compression.ZipFile]::OpenRead($piriturZip)
    try {
        if ($piriturArchive.Entries.Count -ne $piriturExpected.Count) { throw 'A lista de arquivos do ZIP diverge da entrega.' }
        $piriturSeen = @{}
        foreach ($piriturEntry in $piriturArchive.Entries) {
            if (!$piriturExpected.ContainsKey($piriturEntry.FullName) -or $piriturSeen.ContainsKey($piriturEntry.FullName) -or !(Test-PiriTurArchiveEntry $piriturEntry.FullName)) {
                throw ('Entrada inesperada no ZIP: ' + $piriturEntry.FullName)
            }
            $piriturSeen[$piriturEntry.FullName] = $true
            $piriturInput = $piriturExpected[$piriturEntry.FullName]
            if ($piriturEntry.FullName -cne $piriturInput.Entry -or $piriturEntry.Length -ne $piriturInput.Length) { throw ('Nome ou tamanho divergente: ' + $piriturEntry.FullName) }
            $piriturStream = $piriturEntry.Open()
            $piriturSha = [System.Security.Cryptography.SHA256]::Create()
            try { $piriturDigest = [BitConverter]::ToString($piriturSha.ComputeHash($piriturStream)).Replace('-', '') }
            finally { $piriturSha.Dispose(); $piriturStream.Dispose() }
            if ($piriturDigest -ne $piriturInput.SHA256) { throw ('Conteudo divergente: ' + $piriturEntry.FullName) }
        }
    } finally { $piriturArchive.Dispose() }
}

function Test-PiriTurAssetReferences([array]$Inputs) {
    $piriturAvailable = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::Ordinal)
    foreach ($piriturInput in $Inputs) { [void]$piriturAvailable.Add($piriturInput.Entry) }
    $piriturReferencePattern = '(?:href|src)=["''](/(?:assets|painel|piria/assets|cadastro/assets)/[^"''<>\s?]+\.(?:css|js|png|webp|jpe?g|svg|woff2?|ico))(?:\?[^"'']*)?["'']'
    foreach ($piriturInput in $Inputs) {
        if ($piriturInput.Entry -cnotmatch '\.(?:php|html|css)$') { continue }
        $piriturAssetText = $piriturUtf8.GetString($piriturInput.Bytes)
        foreach ($piriturAssetMatch in [regex]::Matches($piriturAssetText, $piriturReferencePattern)) {
            $piriturAssetEntry = $piriturAssetMatch.Groups[1].Value.Substring(1)
            if (!$piriturAvailable.Contains($piriturAssetEntry)) {
                throw ('Referencia de arquivo ausente em ' + $piriturInput.Entry + ': ' + $piriturAssetEntry)
            }
        }
    }
}

Assert-PiriTurNoReparsePoint $piriturOutput
Assert-PiriTurNoReparsePoint $piriturZip
$piriturInputs = @(Get-PiriTurInputs)
Test-PiriTurAssetReferences $piriturInputs
if ($Check) {
    if (Test-Path -LiteralPath $piriturZip) {
        Test-PiriTurArchive $piriturInputs
        $piriturArchiveState = 'verified'
    } else { $piriturArchiveState = 'not_created' }
    [pscustomobject]@{ Mode = 'check'; InputFiles = $piriturInputs.Count; InputBytes = ($piriturInputs | Measure-Object -Property Length -Sum).Sum; Archive = $piriturArchiveState; Writes = 0 } | ConvertTo-Json
    return
}
if ((Test-Path -LiteralPath $piriturOutput) -or (Test-Path -LiteralPath $piriturZip)) {
    throw 'Essa versao de entrega ja existe. Nada foi apagado. Use -OutDirectory output/PiriTur-Site-Hostinger-v18 para outra versao.'
}
[System.IO.Directory]::CreateDirectory($piriturOutput) | Out-Null
foreach ($piriturInput in $piriturInputs) {
    $piriturDestination = Join-Path $piriturOutput $piriturInput.Entry
    [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($piriturDestination)) | Out-Null
    $piriturFileStream = [System.IO.File]::Open($piriturDestination, [System.IO.FileMode]::CreateNew)
    try { $piriturFileStream.Write($piriturInput.Bytes, 0, $piriturInput.Bytes.Length) }
    finally { $piriturFileStream.Dispose() }
    if ((Get-FileHash -LiteralPath $piriturDestination -Algorithm SHA256).Hash -ne $piriturInput.SHA256) { throw ('Arquivo divergente: ' + $piriturInput.Entry) }
}
$piriturZipStream = [System.IO.File]::Open($piriturZip, [System.IO.FileMode]::CreateNew)
$piriturZipArchive = New-Object System.IO.Compression.ZipArchive($piriturZipStream, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($piriturInput in $piriturInputs) {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($piriturZipArchive, (Join-Path $piriturOutput $piriturInput.Entry), $piriturInput.Entry, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally { $piriturZipArchive.Dispose(); $piriturZipStream.Dispose() }
Test-PiriTurArchive $piriturInputs
[pscustomobject]@{ Folder = $piriturOutput; Zip = $piriturZip; RootFolder = '.'; FilesVerified = $piriturInputs.Count; ZipBytes = (Get-Item -LiteralPath $piriturZip).Length; SHA256 = (Get-FileHash -LiteralPath $piriturZip -Algorithm SHA256).Hash } | ConvertTo-Json
