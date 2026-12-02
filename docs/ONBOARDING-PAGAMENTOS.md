# Onboarding de pagamentos — Nagabot

Levantamento de fontes oficiais realizado em 02/12/2026. Escopo: permitir escolher um provedor de pagamento por cliente, orientar a abertura de conta no fornecedor ou vincular uma conta existente e testar acesso sem movimentar dinheiro. Nenhuma conta/subconta financeira foi criada, nenhum CPF/documento foi enviado e nenhuma credencial real foi consultada durante esta pesquisa.

## Decisão de produto

Usar o nome **Provedor de pagamento** no painel: Itaú é banco; Asaas oferece conta e serviços de pagamento; iPag oferece PSP/gateway/subadquirência. Uma conta iPag não deve ser apresentada como abertura de conta corrente bancária. O próprio iPag descreve recebimento de valores na conta bancária do estabelecimento. [iPag oficial](https://www.ipag.com.br/), [PSP e gateway](https://blog.ipag.com.br/qual-e-a-diferenca-entre-psp-e-gateway-de-pagamentos/).

O cliente escolhe **um provedor ativo**, dentre os autorizados pelo admin geral. O formulário apresenta duas opções:

- **Não tenho conta:** abre o cadastro oficial do fornecedor em outra aba; o titular conclui cadastro, contratação e verificação diretamente com ele. Depois volta para vincular o acesso.
- **Já tenho conta:** mostra o guia de credenciais do fornecedor e os campos estritamente necessários para aquele provedor/ambiente.

O Nagabot não deve recolher senha bancária, selfie, contrato social ou documentos pessoais para este fluxo inicial. O cadastro externo não retorna automaticamente uma integração pronta. “Conta criada”, “credencial salva”, “conexão validada” e “vendas liberadas” são estados diferentes.

O fornecimento da documentação iPag confirma a referência técnica; não equivale, por si só, à decisão comercial de exibir/liberar iPag para todos os clientes. A liberação continua subordinada ao admin geral.

## Links oficiais verificados

| Provedor | Criar conta / credenciar | Guia da conta existente | Desenvolvedores |
| --- | --- | --- | --- |
| Asaas | [Cadastro oficial](https://www.asaas.com/onboarding/createAccount?customerSignUpOriginChannel=HOME) | [Criar e gerenciar chaves](https://docs.asaas.com/docs/chaves-de-api) | [Documentação Asaas](https://docs.asaas.com/) |
| Itaú Pix | [Abertura PJ oficial](https://www.itau.com.br/empresas/abra-sua-conta) | [Credenciais e certificado](https://devportal.itau.com.br/guia-de-criacao-de-credencial-e-certificado) | [Itaú for Developers](https://devportal.itau.com.br/) |
| iPag | [Credenciamento oficial](https://cadastro.ipag.com.br/) | [Autenticação e credenciais](https://developers.ipag.com.br/pt-br/auth) | [Começo rápido](https://developers.ipag.com.br/pt-br/quickstart) |

O link Asaas foi extraído do botão “Criar conta grátis” da [home oficial](https://www.asaas.com/). O link iPag foi extraído do botão “Crie sua conta” da [home oficial](https://www.ipag.com.br/). A página Itaú é a jornada PJ oficial, sem prometer aprovação do produto API Pix ao abrir a conta.

Ambientes de teste são separados:

- Asaas: [cadastro/acesso Sandbox](https://sandbox.asaas.com/); [guia oficial](https://docs.asaas.com/docs/sandbox).
- iPag: [cadastro Sandbox](https://sandbox.ipag.com.br/service/signup), ligado pela introdução oficial; [app Sandbox](https://sandbox.app.ipag.com.br/), indicado no guia de autenticação. O quickstart também referencia o [painel Sandbox](https://painel-sandbox.ipag.com.br).
- Itaú: não presumir sandbox produtivo equivalente. A documentação atual do portal informa credenciais de produção na jornada de aplicações; confirmar homologação específica do produto com Itaú. [Aplicações e ambientes](https://devportal.itau.com.br/guia-de-criacao-de-aplicacao).

## Contrato de conteúdo para a interface

`apiAccountCreationAvailable` é um indicador do onboarding pretendido no Nagabot. `partner_required` significa que existe fluxo de plataforma/subcontas no fornecedor e sua adoção depende de habilitação, modelo e contrato adequados; ele não autoriza criar uma conta. `false` significa que não foi confirmado um endpoint público de abertura de conta aplicável à integração comum aqui pesquisada. O botão de abertura desta etapa usa sempre `signupUrl`.

```json
[
  {
    "id": "asaas",
    "name": "Asaas",
    "signupUrl": "https://www.asaas.com/onboarding/createAccount?customerSignUpOriginChannel=HOME",
    "credentialGuideUrl": "https://docs.asaas.com/docs/chaves-de-api",
    "developerUrl": "https://docs.asaas.com/",
    "apiAccountCreationAvailable": "partner_required",
    "newAccountInstructions": [
      "Abra o cadastro oficial do Asaas.",
      "Conclua os dados e a análise solicitados pelo fornecedor.",
      "Depois volte ao Nagabot para vincular uma chave de API."
    ],
    "existingAccountInstructions": [
      "Acesse a interface web do Asaas no ambiente escolhido como administrador.",
      "Abra Integrações > Chaves de API e crie uma chave identificada como Nagabot.",
      "Copie a chave exibida uma vez e informe apenas no formulário seguro da integração.",
      "Salve e teste a conexão; validar a chave não libera vendas automaticamente."
    ]
  },
  {
    "id": "itau",
    "name": "Itaú Pix",
    "signupUrl": "https://www.itau.com.br/empresas/abra-sua-conta",
    "credentialGuideUrl": "https://devportal.itau.com.br/guia-de-criacao-de-credencial-e-certificado",
    "developerUrl": "https://devportal.itau.com.br/",
    "apiAccountCreationAvailable": false,
    "newAccountInstructions": [
      "Abra sua conta PJ pelo canal oficial Itaú.",
      "Solicite o produto/API Pix Recebimentos ao responsável da conta.",
      "Prepare aplicação, credenciais e certificado antes de vincular o acesso no Nagabot."
    ],
    "existingAccountInstructions": [
      "No Itaú for Developers, crie a aplicação do produto e vincule o CNPJ autorizado.",
      "Gere Client ID e Client Secret.",
      "Solicite a aprovação do Owner no Bankline para emitir o certificado.",
      "Baixe certificado e chave privada e vincule os arquivos no formulário seguro Nagabot.",
      "Informe a chave Pix da conta e teste autenticação/leitura sem gerar cobrança."
    ]
  },
  {
    "id": "ipag",
    "name": "iPag",
    "signupUrl": "https://cadastro.ipag.com.br/",
    "credentialGuideUrl": "https://developers.ipag.com.br/pt-br/auth",
    "developerUrl": "https://developers.ipag.com.br/pt-br/quickstart",
    "apiAccountCreationAvailable": "partner_required",
    "newAccountInstructions": [
      "Abra o credenciamento oficial iPag.",
      "Conclua a análise e os requisitos solicitados pelo fornecedor.",
      "Depois volte ao Nagabot para vincular API_ID e API_KEY."
    ],
    "existingAccountInstructions": [
      "Acesse app.ipag.com.br; para testes, use sandbox.app.ipag.com.br.",
      "Clique no seu nome > Minha Conta > Credenciais de integração.",
      "Use API_ID e API_KEY do ambiente correto.",
      "Se precisar renovar a chave, revise antes outras integrações que dependem da chave atual.",
      "Informe os dados no Nagabot e teste a conexão sem criar pagamento."
    ]
  }
]
```

Os campos e passos Itaú se referem a **Pix**. Cartão via Rede tem contrato e credenciais próprios; selecionar Itaú Pix não comprova habilitação de cartão.

## Asaas: conta existente e abertura via API

A chave da conta é criada na interface web por administrador e pertence a um ambiente. O valor aparece uma única vez; o painel deve orientar a criar uma chave identificada para a integração. O Nagabot deve enviá-la ao servidor seguro, guardar cifrada e devolver apenas indicadores mascarados. [Guia oficial de chaves](https://docs.asaas.com/docs/chaves-de-api).

Abertura via API existe como **subconta** vinculada a uma conta-pai PJ, em `POST /v3/accounts`. Há distinção entre não-BaaS e BaaS. O fluxo não-BaaS dá acesso ao titular ao Asaas; BaaS exige configuração prévia e conduz a jornada pela plataforma. A criação pode envolver taxas e avaliação regulatória; não deve ser simulada como mera criação de usuário Nagabot. [Criação de subcontas](https://docs.asaas.com/docs/criacao-de-subcontas), [BaaS oficial](https://docs.asaas.com/docs/sobre-baas).

A documentação de BaaS informa período inicial de avaliação com limites de contas, valores e prazo, e necessidade de alinhamento da operação. A adequação deve ser confirmada no contrato antes de transformar o botão do Nagabot em abertura financeira automática. [Criação BaaS e requisitos](https://docs.asaas.com/docs/cria%C3%A7%C3%A3o-de-subcontas-baas).

O onboarding da subconta requer ativação/documentação e acompanhamento de KYC. A API pode retornar `onboardingUrl`; aprovação cadastral não se deduz da presença de `apiKey`. Quando aplicável, o estado final é consultado em `GET /v3/myAccount/status`, com `general=APPROVED`, além dos eventos próprios. [Fluxo de aprovação](https://docs.asaas.com/docs/detalhamento-do-fluxo-de-aprova%25C3%25A7%25C3%25A3o-de-subcontas), [documentação por link](https://docs.asaas.com/docs/onboarding-e-envio-de-documentos-via-link).

## Itaú: abertura bancária e integração são jornadas diferentes

A abertura PJ oficial coleta identificação e dados da empresa no ambiente do banco. Não foi confirmado endpoint público de abertura de conta bancária para a credencial comum de Pix Recebimentos; esta etapa do Nagabot apenas encaminha ao banco. A conta aberta não garante produto/API contratado. [Abertura PJ](https://www.itau.com.br/empresas/abra-sua-conta).

A aplicação no portal define produto, CNPJ e controles de acesso. O cliente precisa preparar credencial e certificado apropriados à API. Para certificado, a aprovação do representante/Owner ocorre no Bankline; apenas Client ID/Secret sem certificado não compõe a integração mTLS. [Aplicações](https://devportal.itau.com.br/guia-de-criacao-de-aplicacao), [credencial/certificado](https://devportal.itau.com.br/guia-de-criacao-de-credencial-e-certificado).

Se a Naga for atuar como integrador parceiro, a empresa cliente seleciona aplicações e integrador e solicita autorização, sujeita a aprovação do Owner. Essa autorização de parceiro não pode ser inventada ou considerada concedida por aceitar um cadastro no Nagabot. [Autorização oficial de integrador](https://devportal.itau.com.br/guia-de-autorizacao).

## iPag: documentação recebida e distinções importantes

O [quickstart fornecido](https://developers.ipag.com.br/pt-br/quickstart) descreve um pagamento em sandbox com `POST /service/payment`, `x-api-version: 2` e HTTP Basic. **Esse POST cria uma transação; não é um health check.** As bases documentadas são `https://sandbox.ipag.com.br` e `https://api.ipag.com.br`.

Na conta existente, o titular acessa o [app produtivo](https://app.ipag.com.br/) ou [app Sandbox](https://sandbox.app.ipag.com.br/), seleciona seu nome, Minha Conta e Credenciais de integração. API_ID é o usuário de Basic Auth; API_KEY é a senha. O guia orienta renovação quando necessário para visualizar uma nova API_KEY. Renovar pode exigir ajustar outras integrações; o Nagabot não deve acionar essa mudança por conta própria. [Autenticação oficial](https://developers.ipag.com.br/pt-br/auth).

A **API Master** documenta `POST /service/resources/establishments`, permitido para contas no plano Master. O estabelecimento é uma subconta/merchant sob a conta Master, com credenciais e dados próprios. Não confundir esse endpoint com abertura de conta corrente ou criação de cliente/pagador. [Referência Master](https://developers.ipag.com.br/pt-br/master/establishments/reference).

Novos estabelecimentos passam por KYC; podem exigir documentos/biometria e retornar `onboarding_link`. Ter chave de API padrão não comprova acesso Master, KYC aprovado ou capacidade de processar vendas. A documentação também descreve impersonação com token de estabelecimento: isso amplia o escopo operacional e precisa ser contratado/implementado separadamente. [Guia de estabelecimentos e KYC](https://developers.ipag.com.br/pt-br/master/establishments/guide).

Para callbacks, a chave privada da loja é usada na assinatura `X-Ipag-Signature` com HMAC-SHA256. Ela não deve ser confundida com API_KEY. Preservar o corpo assinado e confirmar os vetores oficiais, inclusive o tratamento de payload compacto descrito no guia; não validar por serialização arbitrária do objeto já convertido. [Assinatura oficial](https://developers.ipag.com.br/pt-br/payment_callback).

## Teste seguro de conexão e limites do resultado

| Provedor | Teste sem movimentação financeira | O que esse resultado comprova |
| --- | --- | --- |
| Asaas | `GET /v3/finance/balance`, com `access_token` e User-Agent, descartando o saldo da resposta | Acesso autenticado à consulta no ambiente; não comprova habilitação de Pix/cartão, KYC ou webhook |
| Itaú Pix | Obter token por client credentials com mTLS e validar leitura permitida pelo contrato da API | Credencial/certificado e operação lida; não homologa cobrança, recebimento ou callback |
| iPag | Opção documentada: `GET /service/resources/webhooks` com Basic Auth, sem retornar URLs/dados ao cliente | Acesso à configuração consultada; não comprova Master, métodos financeiros, KYC ou assinatura do callback |

Fontes: [consulta de saldo Asaas](https://docs.asaas.com/reference/recuperar-saldo-da-conta), [autenticação Itaú](https://devportal.itau.com.br/autenticacao-documentacao), [consultar/listar webhooks iPag](https://developers.ipag.com.br/pt-br/webhooks/reference).

O teste iPag deve validar o contrato de resposta e tratar 403 como falta de acesso à operação, não como prova de chave inválida. Não substituir por criação de pagamento. Se a conta não possuir acesso à consulta escolhida, confirmar com o fornecedor outra leitura adequada ao plano antes de marcá-la como validada.

Todos os testes usam destinos fixos por fornecedor/ambiente, TLS válido, timeout, limites de resposta e bloqueio de redirects. Não aceitar URL arbitrária do cliente nem registrar Authorization, API Key, certificado/chave, saldo ou corpo bruto de erros. Exibir somente resultado e orientação sanitizados. Reexecutar o teste após troca de chave, certificado, ambiente ou recebedor.

Validar conexão não altera `salesReady` nem `homologated`. Liberação de vendas exige métodos efetivamente implementados, conta aprovada para operar, webhook autenticado/conciliado e homologação financeira por ambiente. Nenhum débito ou cadastro financeiro deve ocorrer ao clicar em “Testar conexão”.

## Um provedor por cliente sem perder conciliação

Esta seção descreve requisitos internos do Nagabot.

- A escolha ativa é única por tenant e validada no servidor; a interface não basta para impor essa restrição.
- Alterar a escolha não move transações antigas para o novo provedor. Cada venda conserva tenant, provedor, ambiente, conta/recebedor e referência original.
- Na troca, pausar novas cobranças, testar a nova configuração e invalidar a homologação anterior. Pagamentos pendentes permanecem conciliados no provedor original.
- Webhooks antigos não podem ser descartados só porque outro provedor foi selecionado. Deduplicação e tratamento de eventos continuam vinculados à transação e ao contexto original.
- Não criar um segundo banco silenciosamente como fallback após timeout. Resultado financeiro incerto exige consulta/concilição antes de tentar nova cobrança.
- O histórico de integrações é operacional; “um provedor ativo” não exige apagar chaves/contas ou referências necessárias à conciliação.

## O que fica pendente

Decidir a liberação comercial do iPag nesta etapa; homologar os métodos financeiros e callbacks; confirmar plano/permissões de cada estabelecimento; definir se haverá abertura por API no futuro e firmar os modelos de parceiro/Master/BaaS necessários. Até essas definições, o onboarding seguro é cadastro oficial externo ou vínculo de conta existente, sem abertura financeira automática dentro do Nagabot.
