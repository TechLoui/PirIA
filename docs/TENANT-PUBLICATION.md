# Revisão e publicação dos estabelecimentos

O cadastro do cliente cria um perfil privado. O responsável preenche apresentação, contatos, localização e fotos, depois envia para revisão. O administrador geral confere as informações e a autorização de uso das fotos antes de publicar. Não há publicação automática por pagamento, contratação ou upload de imagem.

## Dados exibidos

A publicação gera um registro de catálogo com identificador `tenant-<id do cliente>`, vinculado ao cliente por `catalogueBusinessId`. O registro recebe os campos públicos normalizados: nome, categoria, apresentação, endereço, contatos, localização, fontes e fotos aprovadas. Orientações internas de atendimento, URL privada do sistema de reservas, conversas, documentos de cobrança e credenciais não são copiados para o catálogo. Benefícios comerciais ou reservas não são habilitados por inferência.

As fontes são URLs realmente informadas no site, Instagram ou Google Maps do estabelecimento. Ao publicar, a gestão confirma sua revisão e registra a data da conferência. Sem ao menos uma dessas URLs a publicação é bloqueada com orientação para completar o cadastro. A plataforma não inventa um endereço de origem para preencher essa exigência.

Cada foto precisa de crédito e fonte. URLs externas continuam aceitas após revisão. Fotos enviadas pelo painel exigem metadados de autorização de uso, vínculo com o mesmo cliente, estado `ready` e a URL canônica do proxy. São marcadas como aprovadas e exibíveis somente na publicação confirmada pelo administrador. Upload isolado não concede acesso público.

## Controle de versão

`createTenantPublicationService({ repository, publicUrl, now })` oferece:

| Método | Entrada | Resultado |
| --- | --- | --- |
| `getAdmin(actor, tenantId)` | Administrador geral autenticado | Prévia pública, versão, situação e bloqueios para publicação |
| `publishAdmin(actor, tenantId, body)` | `{confirm:true, expectedVersion}` | Identificadores, versão publicada, data e projeção pública do registro |

`expectedVersion` deve ser a mesma versão revisada na tela. Campos extras, confirmação ausente, cliente suspenso, perfil não enviado ou versão alterada são rejeitados. As permissões vêm do usuário persistido, nunca de campos de função enviados no request.

O repositório usa `publishTenantProfile(tenantId, {actorUid, expectedVersion, build})`. A transação lê novamente o administrador, o cliente e o registro de catálogo, confirma permissões e versão, e grava perfil publicado e catálogo juntos. O marcador confiável `business.profileVersion` permite repetir a mesma confirmação sem duplicar a publicação. O retorno da transação é `{tenant,business}`. A versão do perfil é mantida na publicação; uma edição posterior cria uma nova versão em rascunho.

Editar ou remover fotos no rascunho preserva o snapshot já aprovado. Depois de reenviar e publicar a revisão, o catálogo troca para a nova versão. Se uma foto enviada deixa de constar nesse snapshot, o proxy público passa a negar seu conteúdo. O blob privado continua disponível na galeria para restauração autorizada.

## Integração

As rotas administrativas devem proteger origem, sessão e frequência de mutações. A confirmação da interface deve mencionar a revisão dos dados e a autorização das fotos. Após publicar, invalide o cache local do serviço de catálogo; o repositório Firestore também atualiza a revisão compartilhada do catálogo. O leitor do catálogo remove os metadados confiáveis (`profileVersion`, datas e usuário) antes de chamar `normalizeBusiness`, e a projeção `publicBusiness` não os entrega ao visitante.

Um erro de gravação da auditoria após uma publicação confirmada não provoca uma segunda publicação. Em resposta de rede incerta, a gestão deve recarregar a revisão: o mesmo comando é idempotente e a versão impede sobrescrever alterações posteriores.

## Verificação

14 testes locais usam repositório em memória, contrato Firestore simulado, processamento real de imagem sintética pelo Sharp e catálogo real. Conferem bloqueios, permissões persistidas, revogação e alteração de versão entre leitura e gravação, publicação concorrente idempotente, isolamento dos dados internos, fontes, crédito, autorização de foto, cliente suspenso, galeria privada antes da aprovação e retirada pública após republicação. Nenhum estabelecimento real foi publicado ou alterado para testar.

```powershell
node --test test/piritur-tenant-publication.test.js
```
