# Leituras leves dos painéis dos clientes

O dashboard consulta somente os campos necessários para suas métricas. A caixa de conversas consulta um resumo para a lista lateral; mensagens e anotações são carregadas pelo GET individual quando uma conversa é selecionada.

`listTenantWorkspaceRecords(tenantId, kind, options)` mantém as leituras completas existentes quando `summary` está ausente. Há dois resumos fechados, sem aceitar listas arbitrárias de campos:

| Resumo | Campos além de id e tenantId |
| --- | --- |
| summary true, leads | createdAt, stage |
| summary true, conversations | createdAt |
| summary true, properties | status, inventory |
| summary true, requests | createdAt, status |
| summary true, usage | day, count |
| summary inbox, conversations | contactName, phone, channel, status, mode, lastMessage, createdAt, updatedAt |

O serviço mascara o telefone e retira o número bruto da resposta da lista. O dashboard não precisa ler nomes, contatos, mensagens, anotações, histórico, recibos internos ou identificadores privados do WhatsApp. O detalhe da conversa continua disponível somente ao usuário autorizado no estabelecimento correspondente.

No Firestore, `select()` aplica a máscara antes de transferir os documentos. O adaptador em memória e o fallback de testes também aplicam uma projeção final. Todos os registros preservam a conferência de identidade entre caminho, id e tenantId; uma projeção não corrige silenciosamente um documento inconsistente. O limite existente de registros continua detectando excesso para evitar relatórios parciais apresentados como completos.

Essa alteração reduz o volume transferido e a desserialização, especialmente em conversas com muitas mensagens. Não reduz a quantidade de documentos faturados pelo Firestore nem cria novas consultas. Não modifica o orçamento da IA, o histórico detalhado ou o fluxo do WhatsApp.

Sete testes específicos verificam projeção por coleção, máscara aplicada na consulta Firestore, ausência de dados pessoais nas leituras do dashboard, detalhe preservado, isolamento entre clientes, identidades divergentes e fallback sem select. A execução combinada com HTTP, workspace e IA/WhatsApp passou em 31 testes, sem acesso a provedores reais.

```powershell
node --test test/piritur-tenant-summary.test.js test/piritur-tenant-workspace.test.js test/piritur-client-panels-http.test.js test/piritur-tenant-ai-whatsapp.test.js
```
