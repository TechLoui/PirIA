# CRM comercial da PiriTur

O CRM registra o relacionamento comercial com clientes já existentes na plataforma. Há um perfil por `tenantId`, persistido em `nagabot/main/tenantCrm/{tenantId}`. O cadastro de clientes existente não foi alterado; consultar um perfil ainda não configurado apresenta os valores iniciais sem criar registros.

Somente o administrador geral ativo pode consultar e editar o CRM. Cada operação verifica novamente o usuário persistido. Administradores de estabelecimentos não têm acesso a esses dados.

## API

- `GET /api/nagabot/admin/crm`: `{ profiles, summary }`; inclui os clientes existentes, com até 500 registros por consulta.
- `GET /api/nagabot/admin/tenants/:id/crm`: `{ profile }`.
- `PUT /api/nagabot/admin/tenants/:id/crm`: edição parcial; retorna `{ profile }`.

O perfil retornado contém `id`, `tenantId`, `tenantName`, `personType`, `legalName`, `documentMasked`, `documentConfigured`, `contactName`, `email`, `phone`, `stage`, `partnerStatus`, `isFeatured`, `paymentMethod`, `nextContactDate`, `notes` e `updatedAt`. O resumo contém `total`, `configured`, `activePartners`, `featured` e `byStage`.

Campos aceitos no PUT:

| Campo | Regra |
| --- | --- |
| `personType` | `pf` ou `pj`; inicial `pj` |
| `legalName` | Até 160 caracteres; inicial é o nome do cliente |
| `document` | CPF numérico com 11 dígitos ou CNPJ com 12 caracteres alfanuméricos e 2 dígitos verificadores, com verificação dos dígitos; aceita pontuação e CNPJs numéricos existentes |
| `contactName` | Até 120 caracteres |
| `email` | Opcional; válido, até 254 caracteres |
| `phone` | Opcional; 11 a 13 dígitos, aceita formatação brasileira |
| `stage` | `lead`, `contacted`, `proposal`, `active` ou `paused`; inicial `lead` |
| `partnerStatus` | `inactive` ou `active`; inicial `inactive` |
| `isFeatured` | Booleano; exige parceria ativa; inicial `false` |
| `paymentMethod` | `boleto`, `pix`, `credit_card` ou `not_defined`; inicial `not_defined` |
| `nextContactDate` | Opcional; data real em `YYYY-MM-DD` |
| `notes` | Até 2.000 caracteres |

Omitir `document` preserva o documento existente. Enviar `document: ""` remove o documento. Alterar PF/PJ quando há documento exige substituí-lo ou removê-lo explicitamente. Nenhum endpoint devolve o documento integral, mesmo ao administrador geral.

A validação do CNPJ alfanumérico segue o [manual técnico da Receita Federal](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/manual-dv-cnpj.pdf): conversão dos caracteres por ASCII menos 48 e cálculo módulo 11. Letras minúsculas são normalizadas para maiúsculas antes de cifrar.

## Privacidade e exibição pública

O documento é cifrado com AES-256-GCM pelo cofre existente. O contexto inclui cliente, versão e a identidade exclusiva `crm-document`, separada dos provedores reais. Esse cofre utiliza o tipo técnico `payments` e o ambiente de contexto `sandbox`; isso não configura integração nem executa operação financeira. A máscara revela apenas os dois últimos dígitos. O registro de auditoria contém somente ação, autor, cliente e horário.

`repository.listPublicPartners()` devolve somente `tenantId`, `partnerStatus` e `isFeatured`, e somente quando a parceria está ativa e o cliente correspondente está ativo. O Firestore consulta projeções desses campos e do estado do cliente. Notas, contatos, documentos e dados cifrados nunca fazem parte dessa resposta pública. A associação com uma empresa do catálogo usa o campo interno `tenantId`.

Ativar uma parceria representa aprovação comercial manual. Não confirma pagamento nem altera o estado financeiro da assinatura. A suspensão do cliente retira sua elegibilidade pública mesmo que a parceria esteja marcada como ativa.

## Assinaturas e boletos

`paymentMethod` é apenas a preferência comercial de pagamento. Salvar `boleto` não emite boleto, cria cobrança, abre conta ou cria assinatura. A emissão remota continua indisponível. A vinculação e consulta de assinaturas existentes permanece na área financeira já implementada; novas configurações financeiras continuam iniciando no ambiente de testes (`sandbox`). Nenhuma integração ou credencial financeira é alterada pelo CRM.

Validação local: `node --test test/piritur-crm.test.js`.
