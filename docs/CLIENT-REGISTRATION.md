# Cadastro de clientes por convite — PiriTur

O administrador cria um link para o cliente preencher os próprios dados. Enviar o formulário não cria usuário, assinatura, cobrança, conta iPag, recebedor ou parceria pública. O cadastro fica em conferência; a aprovação cria o cliente e seu CRM na mesma transação, com acesso ainda pendente de provisionamento.

## Operação

1. Na central, selecione um contato da prospecção ou informe o nome do negócio. A lista inicial de 16 nomes continua sendo uma lista comercial; o convite não presume contato, documento ou classificação fiscal.
2. Gere o convite com validade de 1 a 30 dias (padrão: 14). Copie o link retornado e encaminhe ao responsável. Criar o convite não envia mensagem.
3. O responsável abre `/cadastro/#convite=...`, preenche os dados em etapas e confirma a ciência sobre o uso deles para o cadastro.
4. A central recebe a submissão para conferência. O documento aparece mascarado, embora seja validado e armazenado cifrado para o financeiro.
5. Ao aprovar, a plataforma grava o cliente e os dados de cobrança, com `accessStatus: pending_access`, apresentação em rascunho e CRM em proposta. As permissões, o acesso Firebase e as condições comerciais precisam ser liberados pelo fluxo administrativo correspondente.

O cadastro não formaliza contratação nem aceita cobrança automática. Os valores de R$ 60/mês no plano geral e R$ 30/mês para PF nos primeiros 12 meses são a política comercial exibida para orientação, não uma emissão ou ativação no iPag. A adesão comercial, a parceria e a eventual cobrança são ações separadas.

## Dados solicitados

- Negócio: nome comercial, segmento e apresentação opcional; site e Instagram opcionais, somente HTTPS público.
- Responsável e cobrança: PF/PJ, nome ou razão social, CPF/CNPJ válido, nome do responsável, e-mail e WhatsApp brasileiro com DDD.
- Endereço de cobrança: logradouro, número, bairro, cidade, UF e CEP; complemento opcional.
- Ciência sobre o uso dos dados para cadastro, obrigatória. Não há senha neste formulário.

Segmentos seguem os identificadores do catálogo: `hospedagem`, `gastronomia`, `passeios`, `compras` e `servicos`. O CPF e o CNPJ têm dígitos verificadores conferidos; o CNPJ alfanumérico pode ser cadastrado. A homologação do método de boleto para CNPJ alfanumérico continua sendo uma condição separada da aceitação cadastral.

Os limites de nome legal (80 caracteres), e-mail (80), logradouro (100), número (10), cidade (80) e complemento (50) permitem reaproveitar o cadastro no fluxo atual de boleto sem cortar dados silenciosamente.

## API

Somente o administrador geral ativo pode acessar as rotas administrativas. A autorização persistida é verificada novamente dentro da transação que altera um convite ou aprova um cadastro.

| Método e rota | Entrada | Retorno |
| --- | --- | --- |
| `GET /api/nagabot/admin/registration-invites` | — | `{ invitations, commercialPolicy }` |
| `POST /api/nagabot/admin/registration-invites` | `{ businessName?, prospectId?, expiresInDays? }` | `{ invitation, registrationUrl }` |
| `GET /api/nagabot/admin/registration-invites/:id` | — | `{ invitation, submission?, commercialPolicy }`; documento somente mascarado |
| `POST /api/nagabot/admin/registration-invites/:id/revoke` | `{ confirm: true }` | `{ invitation }` |
| `POST /api/nagabot/admin/registration-invites/:id/approve` | `{ confirm: true }` | `{ invitation, tenantId }` |
| `GET /api/piria/registration` | Cabeçalho `X-Registration-Token` | `{ invitation, commercialPolicy, categories }` sem dados pessoais |
| `POST /api/piria/registration` | Mesmo cabeçalho; campos do formulário como JSON direto | `{ invitation, received: true }` sem eco dos dados pessoais |

Exemplo de estrutura da submissão, com valores fictícios:

```json
{
  "businessName": "Negócio de exemplo",
  "personType": "pj",
  "legalName": "Razão social do exemplo",
  "document": "CPF/CNPJ informado pelo responsável",
  "contactName": "Nome do responsável",
  "email": "contato@example.com",
  "phone": "+55 62 99999-9999",
  "billingAddress": {
    "street": "Logradouro",
    "number": "10",
    "district": "Bairro",
    "city": "Pirenópolis",
    "state": "GO",
    "zipcode": "72980000",
    "complement": ""
  },
  "businessCategory": "hospedagem",
  "summary": "Apresentação opcional do negócio.",
  "website": "https://example.com/",
  "instagram": "",
  "acceptedPrivacy": true
}
```

Os campos desconhecidos são recusados. O corpo não aceita `tenantId`, status comercial, permissões, preço, credenciais, assinatura, senha ou destino de pagamento.

## Privacidade, persistência e concorrência

O convite usa um token aleatório de 32 bytes. Ele aparece apenas no fragmento do link retornado uma vez ao administrador, fora da query e do caminho enviados ao servidor. O formulário transmite o token no cabeçalho dedicado. O servidor armazena somente seu SHA-256 como identificador de `nagabot/main/clientRegistrations/{hash}`; o identificador administrativo de 64 caracteres não serve como token público.

O payload inteiro, incluindo documento, contatos e endereço, é cifrado com AES-256-GCM pelo cofre existente. O contexto próprio usa `client-registration`, UUID de cliente reservado e versão de submissão. A marca técnica de contexto `payments/sandbox` separa a chave derivada; não ativa uma integração ou ambiente financeiro. O documento é novamente cifrado no contexto `crm-document` ao aprovar; o envelope do convite não é reutilizado para o CRM.

Listagem, resposta pública e auditoria não contêm o token original, o documento integral ou o envelope cifrado. A consulta administrativa individual permite conferir os campos do formulário, mas mantém o documento mascarado. Cabeçalhos com token e corpos de cadastro não devem ser registrados em logs.

Uma transação serial em memória ou do Firestore protege a submissão. Reenvio dos mesmos dados normalizados retorna sucesso sem substituir envelope, versão ou horário. Um HMAC com o token e o payload normalizado distingue reenvios sem armazenar um resumo enumerável de dados pessoais. Dados diferentes após o envio exigem contato com a equipe, retornando conflito; nunca sobrescrevem a submissão anterior.

Convite expirado deixa de aceitar novos dados. A validade não impede revisar um cadastro recebido a tempo. Revogar um convite interrompe seu uso e sua aprovação; um cliente já aprovado é gerenciado na central, sem ser desativado por revogação do link. Aprovar repetidamente cria somente um cliente/CRM; colisão com um identificador existente interrompe toda a transação.

Os registros privados de comunicação ficam em `nagabot/main/communications_{kind}` para os tipos fechados `templates`, `previews`, `outbox`, `settings` e `whatsapp-auth`. A persistência genérica não envia mensagens, não cria boletos e não transforma uma prévia em ação. Os serviços responsáveis continuam exigindo autorização e validação do conteúdo antes de usar esses registros.

## Validação

`node --test test/piritur-client-registration.test.js` exercita tokens, documento/contatos cifrados, isolamento dos contextos, respostas sem dados pessoais, reenvio concorrente, expiração/revogação, autorização persistida, aprovação atômica, colisões e reinício com Firestore simulado. Não cria clientes nem envia mensagens ou cobranças em produção.
