# Galeria dos estabelecimentos

O painel permite adicionar fotos em um formulário de duas etapas: escolher o arquivo e informar legenda, crédito e autorização de uso. A galeria mostra miniaturas, ampliação, remoção do perfil em edição e restauração de fotos enviadas anteriormente. As URLs externas já cadastradas são preservadas e continuam sujeitas à revisão do catálogo.

## Limites e tratamento

O servidor aceita JPEG, PNG e WebP estáticos de até 8 MiB e 24 megapixels. O MIME declarado é comparado com o formato efetivamente decodificado. SVG, arquivo inválido, animação, imagem com dimensões excessivas e base64 não canônico são rejeitados antes da gravação. Sharp aplica a orientação, reduz o lado maior para até 1600 pixels sem ampliar e gera WebP com qualidade 82, removendo EXIF, ICC e demais metadados de origem. O processamento tem limite de oito segundos.

Há até 12 fotos por perfil, contando URLs manuais e reservas de upload em andamento. O contador e a versão são conferidos na transação do cliente. Metadados e anexo ao perfil são gravados juntos; o objeto usa um caminho aleatório no escopo hash do estabelecimento. O cliente não escolhe o caminho, o identificador ou a revisão da foto. A confirmação de autorização e seu horário ficam nos metadados privados. Um histórico de 200 registros exige manutenção antes de novos uploads; esse limite protege o documento de controle e não altera a quantidade de fotos públicas permitida.

O upload exige expectedVersion igual à versão atual do perfil. Uma edição ou upload concorrente invalida a versão antiga. Falhas anteriores ao anexo deixam uma reserva failed, sem publicação. A limpeza só remove uma reserva privada; um objeto cujo anexo já foi confirmado não é apagado se a resposta de persistência se perder. O administrador pode conferir a galeria após uma resposta incerta.

## Acesso e publicação

O Storage permanece privado. A aplicação não usa makePublic, download tokens permanentes ou URLs assinadas gravadas no catálogo. A miniatura privada usa a sessão do painel e verifica a associação do usuário ao cliente. Operadores podem consultar; somente administradores do estabelecimento ou o administrador geral alteram a galeria.

As fotos no perfil usam uma URL estável do proxy /api/piria/media/:tenantId/:mediaId. Antes de salvar um perfil, o servidor valida que toda URL reservada pertence a um arquivo ready do mesmo estabelecimento. Colar uma URL gerenciada de outro cliente ou de uma área privada é rejeitado. Alterações parciais dos demais campos preservam os anexos existentes.

O proxy público só devolve bytes quando o cliente está ativo, sua catalogueBusinessId aponta para o registro correto e o catálogo contém exatamente aquela URL em uma foto approved com displayAllowed true. O hash dos bytes é conferido na leitura. Uma foto apenas enviada não é pública. Retirar uma foto do perfil em edição preserva uma versão já aprovada até a gestão publicar a revisão; após retirar a referência do catálogo, o proxy passa a negar a leitura pública. Remoção do perfil é reversível e não apaga indiscriminadamente objetos publicados.

## Configuração

```text
NAGABOT_FIREBASE_STORAGE_BUCKET=<nome exato de um bucket existente do projeto autorizado>
```

createConfiguredTenantMediaStorage recebe env, demo e o Firebase app ou um bucket autenticado. Em demonstração usa memória, sem disco nem cloud. Em produção, variável ausente ou bucket indisponível mantém o envio desativado, com aviso visível no painel. O adaptador não cria bucket, não muda plano de faturamento e não altera IAM.

Para aceitar uploads, o adaptador exige publicAccessPrevention enforced ou política IAM verificável e válida sem allUsers/allAuthenticatedUsers. Falha de leitura, política malformada ou acesso público impedem novos uploads. Quando o bucket usa acesso por objeto (UBLA desligado), cada gravação força predefinedAcl private, independentemente da ACL padrão do bucket. A aplicação não modifica PAP, IAM, UBLA nem objetos fora de seu prefixo. Gravações usam ifGenerationMatch 0, conteúdo image/webp e cache privado; leituras são limitadas a 8 MiB e dez segundos. O prefixo é piritur/tenants/<hash>/<UUID>.webp e não se mistura com outros namespaces do projeto.

A consulta inicial de metadados realizada em 03/12/2026 retornou HTTP 404 para os dois nomes padrão. Após a inicialização do Storage confirmada pelo usuário, a nova consulta com a conta de serviço existente e project_id conferido confirmou fut-ia-97aeb.firebasestorage.app na região US-EAST1, UBLA desligado, PAP inherited e IAM legível sem principais públicos. O nome appspot.com continua inexistente. Esse bucket é compatível com IAM verificado e ACL privada por objeto, depois de configurar a variável no runtime. Não criamos bucket nem alteramos suas políticas. As consultas deste componente não enviaram fotos reais de usuários.

Fontes primárias: [Firebase Admin Storage](https://firebase.google.com/docs/storage/admin/start), [construtor e limites do Sharp](https://sharp.pixelplumbing.com/api-constructor/), [saída e remoção de metadados](https://sharp.pixelplumbing.com/api-output/) e [prevenção de acesso público no Cloud Storage](https://cloud.google.com/storage/docs/public-access-prevention).

## Integração das rotas

| Rota | Serviço |
| --- | --- |
| GET /api/nagabot/tenants/:id/media | list(actor, id) |
| POST /api/nagabot/tenants/:id/media | upload(actor, id, body) |
| POST /api/nagabot/tenants/:id/media/:mediaId/detach | detach(actor, id, mediaId, body) |
| POST /api/nagabot/tenants/:id/media/:mediaId/attach | attach(actor, id, mediaId, body) |
| GET /api/nagabot/tenants/:id/media/:mediaId/content | content(actor, id, mediaId) |
| GET /api/piria/media/:tenantId/:mediaId | publicContent(tenantId, mediaId) |

O upload envia base64, mime, caption, attribution, rightsConfirmed true e expectedVersion. Anexar ou remover exige confirm true e expectedVersion. A rota de upload deve conferir sessão, origem e limite de tentativas antes de aceitar JSON com até 12 MiB; as demais rotas podem manter o limite menor padrão. Leituras de conteúdo retornam bytes, contentType e etag; listas e alterações retornam metadados sem caminhos de Storage ou tokens.

O componente público exporta window.PiriturMedia.create({ api, tenantId, profile, canEdit, toast, isCurrent, onSaved }) e devolve um HTMLElement com dispose(). Ele carrega somente metadados ao abrir e impede envio duplo. O estado indisponível desativa a seleção e não simula upload concluído.

## Validação

22 testes locais passaram: 16 do tratamento/serviço/Storage, dois dos handlers reais da interface e quatro existentes do perfil. Usam imagens sintéticas locais, adaptador em memória e Firestore contratual simulado. Cobrem EXIF/orientação, limites, animação, MIME, autorização, URLs cruzadas, quota concorrente, versões, falha de confirmação após commit, remoção/restauração, publicação aprovada, bucket com IAM privado sem UBLA e rejeição de IAM público/ilegível. Outros seis testes HTTP exercitam o servidor Express real, inclusive origem e autorização antes do JSON grande, ativação, associação entre clientes e publicação completa. Não houve upload de imagem de usuário em produção.

```powershell
node --test test/piritur-tenant-media.test.js test/piritur-tenant-media-ui.test.js test/piria-clients.test.js
```
